import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    AndroidDriver,
    errorMessage as adbErrorMessage,
    findNode,
    findNodeByDesc,
    findNodeByText,
} from './harness/adb';
import type { UiNode, UiSnapshot } from './harness/adb';
import {
    authorizeDevice,
    connectExternalBackend,
    errorMessage,
    fetchChannelPreferences,
    readRealTunerAddress,
    signIn,
    startLocalBackend,
} from './harness/server';
import type { BackendContext, ChannelPreference } from './harness/server';
import { selectEmulatorSerial } from './harness/emulator';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ANDROID_DIR = resolvePath(SCRIPT_DIR, '..');

const APP_PACKAGE = 'com.hdhomey.app.debug';
const SERVER_NAME = 'Harness';
const DEFAULT_AVD = 'test_avd';
const DEFAULT_SDK_ROOT = '/opt/android-sdk';
const EMULATOR_DEVICE_TIMEOUT_MS = 60_000;
const EMULATOR_BOOT_TIMEOUT_MS = 180_000;
const BUILD_TIMEOUT_MS = 600_000;
const API_POLL_MS = 500;
const API_WAIT_MS = 10_000;
const PLAYBACK_FRAME_GAP_MS = 1_200;
const PLAYBACK_CONTROLS_HIDE_TIMEOUT_MS = 8_000;
const PLAYBACK_FAKE_TIMEOUT_MS = 20_000;
const PLAYBACK_REAL_TIMEOUT_MS = 75_000;
const MAX_BUILD_TAIL = 800;
const ADD_SERVER_ERROR_PATTERN = /(cannot reach server|connection timed out|server responded but health check failed|failed to connect|unable to resolve host|network error)/i;
const PAIRING_ERROR_PATTERN = /(could not generate device code|failed to generate device code|failed to start pairing|cannot reach server|polling error)/i;
const AUTH_ERROR_PATTERN = /(authorization denied|code has expired|pairing error|polling error)/i;
const CHANNEL_LIST_ERROR_PATTERN = /(no server selected|no tuners available|failed to discover|failed to load channels|network error)/i;
const FAVORITE_DESC_PATTERN = /^(Add|Remove) (.+) (?:to|from) favorites$/;
const HIDE_DESC_PATTERN = /^(Hide|Unhide) /;
const OFFLINE_NOTICE_TEXT = 'Offline - showing cached channels';
const OFFLINE_RELOAD_TIMEOUT_MS = 45_000;

interface CliOptions {
    serverUrl?: string;
    username?: string;
    password?: string;
    avd: string;
    runDir?: string;
    skipBuild: boolean;
    keepEmulator: boolean;
    realTuner: boolean;
    help: boolean;
}

interface AndroidTools {
    sdkRoot: string;
    adbPath: string;
    emulatorPath: string;
}

interface EmulatorState {
    serial: string;
    started: boolean;
}

interface StepRecord {
    index: number;
    name: string;
    status: 'PASS' | 'FAIL';
    durationMs: number;
    message?: string;
    artifactDir: string;
}

interface StepContext {
    dir: string;
    capture: (label?: string) => Promise<void>;
}

interface RunContext {
    harness: Harness;
    driver: AndroidDriver;
    backend: BackendContext;
    component: string;
    runDir: string;
}

class StepFailure extends Error {
    readonly record: StepRecord;

    constructor(record: StepRecord) {
        super(record.message ?? `Step "${record.name}" failed`);
        this.record = record;
    }
}

class Harness {
    readonly steps: StepRecord[] = [];
    readonly runDir: string;
    driver: AndroidDriver | null = null;

    constructor(runDir: string) {
        this.runDir = runDir;
    }

    async step(name: string, run: (context: StepContext) => Promise<void>): Promise<void> {
        const index = this.steps.length + 1;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const dir = join(this.runDir, `${String(index).padStart(2, '0')}-${slug}`);
        await mkdir(dir, { recursive: true });
        const record: StepRecord = {
            index,
            name,
            status: 'PASS',
            durationMs: 0,
            artifactDir: dir,
        };
        this.steps.push(record);
        const started = Date.now();
        process.stdout.write(`STEP ${String(index).padStart(2, '0')}: ${name}\n`);
        try {
            await run({
                dir,
                capture: async (label?: string) => {
                    await this.capture(dir, label);
                },
            });
            if (this.driver !== null) {
                await this.capture(dir);
            }
            record.durationMs = Date.now() - started;
            process.stdout.write(`PASS ${name}\n`);
        } catch (error) {
            record.status = 'FAIL';
            record.message = adbErrorMessage(error);
            record.durationMs = Date.now() - started;
            if (this.driver !== null) {
                try {
                    await this.capture(dir, 'failure');
                } catch {
                    // Failure capture must not hide the original step failure.
                }
            }
            process.stdout.write(`FAIL ${name} — ${record.message}\n`);
            throw new StepFailure(record);
        }
    }

    private async capture(dir: string, label?: string): Promise<void> {
        const driver = this.driver;
        if (driver === null) {
            return;
        }
        const suffix = label === undefined || label === '' ? '' : `-${label}`;
        try {
            await driver.screenshot(join(dir, `screenshot${suffix}.png`));
        } catch (error) {
            await writeFile(join(dir, `screenshot${suffix}-error.txt`), `${errorMessage(error)}\n`);
        }
        try {
            const snapshot = await driver.dumpUi();
            await writeFile(join(dir, `ui${suffix}.xml`), snapshot.xml);
        } catch (error) {
            await writeFile(join(dir, `ui${suffix}-error.txt`), `${errorMessage(error)}\n`);
        }
        try {
            await writeFile(join(dir, `logcat${suffix}.txt`), driver.captureLogcat());
        } catch (error) {
            await writeFile(join(dir, `logcat${suffix}-error.txt`), `${errorMessage(error)}\n`);
        }
    }
}

function usage(): string {
    return [
        'Usage: apps/android/scripts/run-harness.sh [options]',
        '',
        'Runs the Android test harness against the real debug app on an emulator.',
        '',
        'Options:',
        '  --server-url <url>   Use an already-running HD Homey server as seen from the emulator',
        '                       (default: start a local HD Homey server with a temp DB and fake tuner)',
        '  --username <name>    Web account username for --server-url pairing authorization',
        '  --password <pass>    Web account password for --server-url pairing authorization',
        '  --avd <name>         AVD to boot when no emulator is running (default: test_avd)',
        '  --run-dir <path>     Directory for this run\'s artifacts (default: apps/android/build/android-harness/runs/<timestamp>)',
        '  --skip-build         Skip Gradle build/install (use the already-installed debug APK)',
        '  --keep-emulator      Leave an emulator running if the harness started it',
        '  --real-tuner         Use harness.tuner.address from untracked local.properties for real channels',
        '  --help               Show this help',
        '',
        'Pairing credentials for --server-url can also be set with',
        'HD_HOMEY_HARNESS_USERNAME and HD_HOMEY_HARNESS_PASSWORD.',
    ].join('\n');
}

function parseArgs(argv: string[]): CliOptions {
    const options: CliOptions = {
        avd: DEFAULT_AVD,
        skipBuild: false,
        keepEmulator: false,
        realTuner: false,
        help: false,
    };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        const next = (): string => {
            const value = argv[index + 1];
            if (value === undefined) {
                throw new Error(`Missing value for ${arg}`);
            }
            index += 1;
            return value;
        };
        switch (arg) {
            case '--server-url':
                options.serverUrl = next();
                break;
            case '--username':
                options.username = next();
                break;
            case '--password':
                options.password = next();
                break;
            case '--avd':
                options.avd = next();
                break;
            case '--run-dir':
                options.runDir = next();
                break;
            case '--skip-build':
                options.skipBuild = true;
                break;
            case '--keep-emulator':
                options.keepEmulator = true;
                break;
            case '--real-tuner':
                options.realTuner = true;
                break;
            case '--help':
            case '-h':
                options.help = true;
                break;
            default:
                throw new Error(`Unknown argument: ${arg}\n\n${usage()}`);
        }
    }
    return options;
}

function sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function timestampForDirectory(date: Date): string {
    const parts = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
        '-',
        String(date.getHours()).padStart(2, '0'),
        String(date.getMinutes()).padStart(2, '0'),
        String(date.getSeconds()).padStart(2, '0'),
    ];
    return parts.join('');
}

function resolveAndroidTools(): AndroidTools {
    const candidates = [
        process.env.ANDROID_HOME,
        process.env.ANDROID_SDK_ROOT,
        DEFAULT_SDK_ROOT,
    ].filter((value): value is string => typeof value === 'string' && value !== '');
    for (const sdkRoot of candidates) {
        const adbPath = join(sdkRoot, 'platform-tools', 'adb');
        const emulatorPath = join(sdkRoot, 'emulator', 'emulator');
        if (existsSync(adbPath) && existsSync(emulatorPath)) {
            return { sdkRoot, adbPath, emulatorPath };
        }
    }
    throw new Error(
        `Android SDK tools (adb and emulator) were not found. Set ANDROID_HOME (tried: ${candidates.join(', ')}).`
    );
}

function listOnlineDevices(adbPath: string): string[] {
    const result = spawnSync(adbPath, ['devices'], { encoding: 'utf8', timeout: 15_000 });
    if (result.error !== undefined) {
        throw new Error(`adb devices failed: ${result.error.message}`);
    }
    const lines = (result.stdout ?? '').split(/\r?\n/).slice(1);
    const devices: string[] = [];
    for (const line of lines) {
        const match = /^(\S+)\s+device$/.exec(line.trim());
        if (match !== null) {
            devices.push(match[1]);
        }
    }
    return devices;
}

function isEmulatorDevice(adbPath: string, serial: string): boolean {
    for (const property of ['ro.kernel.qemu', 'ro.boot.qemu']) {
        const result = spawnSync(
            adbPath,
            ['-s', serial, 'shell', 'getprop', property],
            { encoding: 'utf8', timeout: 10_000 }
        );
        if (result.status === 0 && (result.stdout ?? '').trim() === '1') {
            return true;
        }
    }
    return false;
}

async function ensureEmulator({
    tools,
    avd,
    logPath,
}: {
    tools: AndroidTools;
    avd: string;
    logPath: string;
}): Promise<EmulatorState> {
    const existing = listOnlineDevices(tools.adbPath);
    if (existing.length > 0) {
        const serial = selectEmulatorSerial(
            existing,
            (deviceSerial) => isEmulatorDevice(tools.adbPath, deviceSerial)
        );
        if (serial === null) {
            throw new Error(
                `Connected ADB device(s) (${existing.join(', ')}) are not Android emulators; `
                + 'refusing to target a physical device. Start an emulator or disconnect it and retry.'
            );
        }
        return { serial, started: false };
    }

    const avdListResult = spawnSync(tools.emulatorPath, ['-list-avds'], {
        encoding: 'utf8',
        timeout: 15_000,
    });
    if (avdListResult.error !== undefined) {
        throw new Error(`Could not list Android AVDs: ${avdListResult.error.message}`);
    }
    const availableAvds = (avdListResult.stdout ?? '').split(/\s+/).filter((name) => name !== '');
    if (!availableAvds.includes(avd)) {
        throw new Error(
            `Android AVD "${avd}" was not found. Available AVDs: ${availableAvds.join(', ') || 'none'}`
        );
    }

    writeFileSync(logPath, `[harness] starting emulator -avd ${avd}\n`);
    const logFd = openSync(logPath, 'a');
    let child;
    try {
        child = spawnEmulator(tools, avd, logFd);
    } finally {
        closeSync(logFd);
    }
    if (child.pid === undefined) {
        throw new Error(`Failed to start Android emulator "${avd}" (see ${logPath})`);
    }

    let serial: string | null = null;
    const deviceDeadline = Date.now() + EMULATOR_DEVICE_TIMEOUT_MS;
    while (Date.now() < deviceDeadline) {
        const devices = listOnlineDevices(tools.adbPath);
        const emulatorSerial = selectEmulatorSerial(
            devices,
            (deviceSerial) => isEmulatorDevice(tools.adbPath, deviceSerial)
        );
        if (emulatorSerial !== null) {
            serial = emulatorSerial;
            break;
        }
        await sleep(1000);
    }
    if (serial === null) {
        throw new Error(
            `Android emulator "${avd}" did not appear in adb within ${EMULATOR_DEVICE_TIMEOUT_MS}ms (see ${logPath})`
        );
    }

    const bootDeadline = Date.now() + EMULATOR_BOOT_TIMEOUT_MS;
    while (Date.now() < bootDeadline) {
        const boot = spawnSync(tools.adbPath, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], {
            encoding: 'utf8',
            timeout: 10_000,
        });
        if ((boot.stdout ?? '').trim() === '1') {
            const packageManager = spawnSync(tools.adbPath, ['-s', serial, 'shell', 'pm', 'path', 'android'], {
                encoding: 'utf8',
                timeout: 10_000,
            });
            if (packageManager.status === 0 && (packageManager.stdout ?? '').includes('package:')) {
                return { serial, started: true };
            }
        }
        await sleep(2000);
    }
    throw new Error(
        `Android emulator "${avd}" (${serial}) did not finish booting within ${EMULATOR_BOOT_TIMEOUT_MS}ms (see ${logPath})`
    );
}

function spawnEmulator(tools: AndroidTools, avd: string, logFd: number) {
    const child = spawn(
        tools.emulatorPath,
        [
            '-avd',
            avd,
            '-no-window',
            '-no-audio',
            '-no-snapshot',
            '-no-boot-anim',
            '-memory',
            '2048',
            '-gpu',
            'swiftshader_indirect',
        ],
        {
            detached: true,
            stdio: ['ignore', logFd, logFd],
            env: {
                ...process.env,
                ANDROID_HOME: tools.sdkRoot,
                ANDROID_SDK_ROOT: tools.sdkRoot,
            },
        }
    );
    child.on('error', () => undefined);
    child.unref();
    return child;
}

function buildAndInstall({
    tools,
    serial,
    outputPath,
}: {
    tools: AndroidTools;
    serial: string;
    outputPath: string;
}): void {
    const gradlew = join(ANDROID_DIR, 'gradlew');
    if (!existsSync(gradlew)) {
        throw new Error(`Gradle wrapper not found at ${gradlew}`);
    }
    const result = spawnSync(gradlew, [':app:installDebug', '--no-daemon'], {
        cwd: ANDROID_DIR,
        env: {
            ...process.env,
            ANDROID_HOME: tools.sdkRoot,
            ANDROID_SDK_ROOT: tools.sdkRoot,
            ANDROID_SERIAL: serial,
        },
        encoding: 'utf8',
        timeout: BUILD_TIMEOUT_MS,
        maxBuffer: 64 * 1024 * 1024,
    });
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    writeFileSync(outputPath, output);
    if (result.error !== undefined) {
        throw new Error(`Gradle installDebug failed to start: ${result.error.message}`);
    }
    if (result.status !== 0) {
        const tail = output.trim().slice(-MAX_BUILD_TAIL);
        throw new Error(`Gradle installDebug failed (exit ${result.status ?? 'unknown'}): ${tail}`);
    }
}

function resolveLauncherActivity(adbPath: string, serial: string): string {
    const result = spawnSync(
        adbPath,
        [
            '-s',
            serial,
            'shell',
            'cmd',
            'package',
            'resolve-activity',
            '--brief',
            '-c',
            'android.intent.category.LAUNCHER',
            APP_PACKAGE,
        ],
        { encoding: 'utf8', timeout: 15_000 }
    );
    if (result.error !== undefined) {
        throw new Error(`Could not resolve launcher activity: ${result.error.message}`);
    }
    const lines = (result.stdout ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    const component = lines.find((line) => line.includes('/'));
    if (component === undefined) {
        throw new Error(`Could not resolve a launcher activity for ${APP_PACKAGE}`);
    }
    return component;
}

function editTexts(nodes: UiNode[]): UiNode[] {
    return nodes.filter((node) => node.className.endsWith('EditText'));
}

function findFieldByText(nodes: UiNode[], value: string): UiNode | null {
    return findNode(nodes, (node) => node.className.endsWith('EditText') && node.text === value);
}

function findPlayerError(nodes: UiNode[]): UiNode | null {
    return findNode(nodes, (node) => {
        const text = node.text.trim();
        if (text === 'Retry') {
            return true;
        }
        if (/^(Playback error|Failed to load stream|Unable to load stream|Channel not found|No tuners available|No server configured|Invalid channel ID)/i.test(text)) {
            return true;
        }
        return /playback exception|decoder init|source error|error code/i.test(text) && text.length < 400;
    });
}

async function waitForControlsToHide(driver: AndroidDriver): Promise<void> {
    const deadline = Date.now() + PLAYBACK_CONTROLS_HIDE_TIMEOUT_MS;
    while (Date.now() < deadline) {
        let snapshot: UiSnapshot | null = null;
        try {
            snapshot = await driver.dumpUi();
        } catch {
            snapshot = null;
        }
        if (snapshot !== null) {
            const errorNode = findPlayerError(snapshot.nodes);
            if (errorNode !== null) {
                throw new Error(`Playback failed: ${errorNode.text}`);
            }
            if (findNodeByDesc(snapshot.nodes, 'Exit player') === null) {
                return;
            }
        }
        await sleep(500);
    }
}

async function waitForVideoAdvance(driver: AndroidDriver, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastFrame = driver.rawScreencap();
    while (Date.now() < deadline) {
        await sleep(PLAYBACK_FRAME_GAP_MS);
        const nextFrame = driver.rawScreencap();
        if (!lastFrame.equals(nextFrame)) {
            return;
        }
        lastFrame = nextFrame;
        if (driver.getPid() === null) {
            throw new Error('App process exited while playing the channel');
        }
        let snapshot: UiSnapshot | null = null;
        try {
            snapshot = await driver.dumpUi();
        } catch {
            snapshot = null;
        }
        if (snapshot !== null) {
            const errorNode = findPlayerError(snapshot.nodes);
            if (errorNode !== null) {
                throw new Error(`Playback failed: ${errorNode.text}`);
            }
        }
    }
    throw new Error(
        `Playback did not advance: the player surface was unchanged for ${timeoutMs}ms`
    );
}

async function waitForServerPreferences({
    hostUrl,
    cookie,
    channelName,
    expectedFavorite,
    expectedHidden,
    timeoutMs = API_WAIT_MS,
}: {
    hostUrl: string;
    cookie: string;
    channelName: string;
    expectedFavorite?: boolean;
    expectedHidden?: boolean;
    timeoutMs?: number;
}): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastPreferences: ChannelPreference[] = [];
    while (Date.now() < deadline) {
        lastPreferences = await fetchChannelPreferences({ hostUrl, cookie });
        const preference = lastPreferences.find((item) => item.guideName === channelName);
        const favoriteMatches = expectedFavorite === undefined
            || (expectedFavorite ? preference?.isFavorite === true : preference?.isFavorite !== true);
        const hiddenMatches = expectedHidden === undefined
            || (expectedHidden ? preference?.isHidden === true : preference?.isHidden !== true);
        if (favoriteMatches && hiddenMatches) {
            return;
        }
        await sleep(API_POLL_MS);
    }
    const summary = lastPreferences
        .map((item) => `${item.guideName}:favorite=${String(item.isFavorite)},hidden=${String(item.isHidden)}`)
        .join(', ') || 'none';
    const expected = [
        ...(expectedFavorite === undefined ? [] : [`favorite=${String(expectedFavorite)}`]),
        ...(expectedHidden === undefined ? [] : [`hidden=${String(expectedHidden)}`]),
    ].join(' ');
    throw new Error(
        `Server preferences did not persist ${expected} for "${channelName}" (preferences: ${summary})`
    );
}

function visibleChannelNames(nodes: UiNode[]): string[] {
    const names: string[] = [];
    for (const node of nodes) {
        const match = /^Hide (.+)$/.exec(node.desc);
        if (match !== null && !names.includes(match[1])) {
            names.push(match[1]);
        }
    }
    return names;
}

function findChannelNumberInNodes(nodes: UiNode[], channelName: string): string {
    const nameIndex = nodes.findIndex((node) => node.text === channelName);
    if (nameIndex === -1) {
        return '';
    }
    for (let index = nameIndex - 1; index >= 0; index -= 1) {
        const text = nodes[index].text.trim();
        if (/^\d+(?:\.\d+)?$/.test(text)) {
            return text;
        }
    }
    return '';
}

async function enterSearchQuery(driver: AndroidDriver, query: string): Promise<void> {
    const snapshot = await driver.dumpUi();
    const field = editTexts(snapshot.nodes)[0] ?? null;
    if (field === null) {
        throw new Error('Search field was not found on the channel list');
    }
    driver.tapNode(field);
    driver.typeText(query);
    await driver.waitFor(
        (nodes) => findNode(nodes, (node) => node.className.endsWith('EditText') && node.text === query),
        { description: `search field to contain "${query}"`, timeoutMs: 5_000, intervalMs: 200 }
    );
}

async function clearSearchQuery(driver: AndroidDriver, query: string): Promise<void> {
    const snapshot = await driver.dumpUi();
    const field = findFieldByText(snapshot.nodes, query) ?? editTexts(snapshot.nodes)[0] ?? null;
    if (field === null) {
        throw new Error('Search field was not found while clearing the query');
    }
    driver.tapNode(field);
    driver.keyevent('KEYCODE_MOVE_END');
    for (let index = 0; index < query.length; index += 1) {
        driver.keyevent('KEYCODE_DEL');
    }
}

interface DumpElement {
    attributes: Record<string, string>;
    children: DumpElement[];
    parent: DumpElement | null;
}

function decodeXmlEntities(value: string): string {
    return value
        .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function parseDumpElements(xml: string): DumpElement[] {
    const roots: DumpElement[] = [];
    const stack: DumpElement[] = [];
    const tokenPattern = /<node\b([^>]*?)(\/?)>|<\/node>/g;
    let token = tokenPattern.exec(xml);
    while (token !== null) {
        if (token[0] === '</node>') {
            stack.pop();
        } else {
            const attributes: Record<string, string> = {};
            const attributePattern = /([\w-]+)="([^"]*)"/g;
            let attribute = attributePattern.exec(token[1]);
            while (attribute !== null) {
                attributes[attribute[1]] = decodeXmlEntities(attribute[2]);
                attribute = attributePattern.exec(token[1]);
            }
            const parent = stack[stack.length - 1] ?? null;
            const element: DumpElement = { attributes, children: [], parent };
            if (parent === null) {
                roots.push(element);
            } else {
                parent.children.push(element);
            }
            if (token[2] !== '/') {
                stack.push(element);
            }
        }
        token = tokenPattern.exec(xml);
    }
    return roots;
}

function controlMarkedDisabled(xml: string, desc: string): boolean {
    const matches: DumpElement[] = [];
    const visit = (element: DumpElement): void => {
        if (element.attributes['content-desc'] === desc) {
            matches.push(element);
        }
        for (const child of element.children) {
            visit(child);
        }
    };
    for (const root of parseDumpElements(xml)) {
        visit(root);
    }
    if (matches.length === 0) {
        return false;
    }
    return matches.every((element) => {
        let current: DumpElement | null = element;
        while (current !== null) {
            if (current.attributes.enabled === 'false') {
                return true;
            }
            current = current.parent;
        }
        return false;
    });
}

function preferenceControlNodes(nodes: UiNode[]): UiNode[] {
    return nodes.filter((node) => FAVORITE_DESC_PATTERN.test(node.desc) || HIDE_DESC_PATTERN.test(node.desc));
}

function preferenceControlSignature(nodes: UiNode[]): string {
    return preferenceControlNodes(nodes).map((node) => node.desc).join('|');
}

async function runSteps({ harness, driver, backend, component, runDir }: RunContext): Promise<void> {
    let pairingCode = '';
    let sessionCookie = '';
    let favoriteChannelName = '';

    await harness.step('launch-app', async () => {
        driver.clearAppData();
        driver.clearLogcat();
        driver.wakeAndUnlock();
        const launchOutput = driver.launch(component);
        await writeFile(join(runDir, 'launch-output.txt'), launchOutput);
        await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Your Servers'),
            { description: 'server list title "Your Servers"', timeoutMs: 20_000 }
        );
        const snapshot = await driver.dumpUi();
        const welcome = findNode(snapshot.nodes, (node) => node.text.includes('Welcome to HD Homey'));
        if (welcome === null) {
            throw new Error('Fresh app launch did not show the empty server list welcome state');
        }
    });

    await harness.step('open-add-server', async () => {
        const { node: addButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, 'Add Server') ?? findNodeByText(nodes, 'Add Server'),
            { description: 'Add Server button' }
        );
        driver.tapNode(addButton);
        await driver.waitFor(
            (nodes) => {
                const nameLabel = findNodeByText(nodes, 'Server Name');
                const urlField = findFieldByText(nodes, 'http://');
                return nameLabel !== null && urlField !== null ? nameLabel : null;
            },
            { description: 'Add Server form with name and URL fields', timeoutMs: 10_000 }
        );
    });

    await harness.step('submit-server', async () => {
        const initial = await driver.dumpUi();
        const fields = editTexts(initial.nodes);
        if (fields.length < 2) {
            throw new Error(`Expected two edit fields on Add Server screen, found ${fields.length}`);
        }
        driver.tapNode(fields[0]);
        driver.typeText(SERVER_NAME);
        await driver.waitFor(
            (nodes) => findFieldByText(nodes, SERVER_NAME),
            { description: 'server name field value', timeoutMs: 5_000, intervalMs: 200 }
        );

        const withName = await driver.dumpUi();
        const urlFields = editTexts(withName.nodes);
        const urlField = urlFields[1];
        const previousUrlText = urlField.text;
        driver.tapNode(urlField, 0.9, 0.5);
        driver.keyevent('KEYCODE_MOVE_END');
        for (let index = 0; index < previousUrlText.length; index += 1) {
            driver.keyevent('KEYCODE_DEL');
        }
        driver.typeText(backend.appUrl);
        await driver.waitFor(
            (nodes) => findFieldByText(nodes, backend.appUrl),
            { description: `server URL field to contain ${backend.appUrl}`, timeoutMs: 5_000, intervalMs: 200 }
        );
        driver.hideKeyboardIfShown();

        const { node: connectButton } = await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Connect'),
            { description: 'Connect button' }
        );
        driver.tapNode(connectButton);

        await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && ADD_SERVER_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Adding server failed: ${errorNode.text}`);
                }
                const onServerList = findNodeByText(nodes, 'Your Servers') !== null;
                const serverCard = findNode(
                    nodes,
                    (node) => node.text === SERVER_NAME && !node.className.endsWith('EditText')
                );
                return onServerList && serverCard !== null ? serverCard : null;
            },
            { description: `server list card for "${SERVER_NAME}"`, timeoutMs: 20_000 }
        );
    });

    await harness.step('open-pairing', async () => {
        const { node: serverCard } = await driver.waitFor(
            (nodes) => findNode(
                nodes,
                (node) => node.text === SERVER_NAME && !node.className.endsWith('EditText')
            ),
            { description: `server card "${SERVER_NAME}"` }
        );
        driver.tapNode(serverCard);
        const { node: codeNode } = await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && PAIRING_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Pairing failed: ${errorNode.text}`);
                }
                const title = findNodeByText(nodes, `Pair with ${SERVER_NAME}`);
                const code = findNode(
                    nodes,
                    (node) => title !== null && node.text.length === 6 && /^[A-Z0-9]{6}$/.test(node.text)
                );
                return code;
            },
            { description: 'device pairing code shown on screen', timeoutMs: 15_000 }
        );
        pairingCode = codeNode.text;
        const snapshot = await driver.dumpUi();
        if (findNodeByText(snapshot.nodes, `Pair with ${SERVER_NAME}`) === null) {
            throw new Error(`Pairing screen title did not show "Pair with ${SERVER_NAME}"`);
        }
    });

    await harness.step('authorize-pairing', async () => {
        if (pairingCode === '') {
            throw new Error('No pairing code was captured from the previous step');
        }
        sessionCookie = await signIn({
            hostUrl: backend.hostUrl,
            username: backend.username,
            password: backend.password,
        });
        await authorizeDevice({
            hostUrl: backend.hostUrl,
            cookie: sessionCookie,
            code: pairingCode,
        });
        await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && AUTH_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Pairing authorization failed: ${errorNode.text}`);
                }
                return findNodeByText(nodes, "You're Connected!");
            },
            { description: 'authentication success screen', timeoutMs: 20_000 }
        );
        const snapshot = await driver.dumpUi();
        const connected = findNode(
            snapshot.nodes,
            (node) => node.text.includes(`Connected to ${SERVER_NAME}`)
        );
        if (connected === null) {
            throw new Error(`Success screen did not mention "Connected to ${SERVER_NAME}"`);
        }
    });

    await harness.step('open-channels', async () => {
        const { node: viewChannels } = await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'View Channels'),
            { description: 'View Channels button' }
        );
        driver.tapNode(viewChannels);
        await driver.waitFor(
            (nodes) => {
                const errorNode = findNode(
                    nodes,
                    (node) => node.text !== '' && CHANNEL_LIST_ERROR_PATTERN.test(node.text)
                );
                if (errorNode !== null) {
                    throw new Error(`Channel list failed: ${errorNode.text}`);
                }
                const empty = findNodeByText(nodes, 'No channels found');
                if (empty !== null) {
                    throw new Error('Channel list is empty: "No channels found"');
                }
                return findNode(
                    nodes,
                    (node) => FAVORITE_DESC_PATTERN.test(node.desc) && /^(Add|Remove) /.test(node.desc)
                );
            },
            { description: 'channel list with channel cards', timeoutMs: 20_000 }
        );
    });

    await harness.step('toggle-favorite', async () => {
        const preferred = backend.preferredChannel;
        const { node: star } = await driver.waitFor(
            (nodes) => {
                if (preferred !== null) {
                    return findNode(
                        nodes,
                        (node) => node.desc === `Add ${preferred} to favorites`
                            || node.desc === `Remove ${preferred} from favorites`
                    );
                }
                return findNode(
                    nodes,
                    (node) => FAVORITE_DESC_PATTERN.test(node.desc) && node.desc.startsWith('Add ')
                ) ?? findNode(nodes, (node) => FAVORITE_DESC_PATTERN.test(node.desc));
            },
            {
                description: preferred === null
                    ? 'channel favorite star button'
                    : `favorite star for "${preferred}"`,
            }
        );
        const match = FAVORITE_DESC_PATTERN.exec(star.desc);
        if (match === null) {
            throw new Error(`Unexpected favorite button description: ${star.desc}`);
        }
        const wasFavorite = match[1] === 'Remove';
        const channelName = match[2];
        const expectedFavorite = !wasFavorite;
        const expectedDesc = expectedFavorite
            ? `Remove ${channelName} from favorites`
            : `Add ${channelName} to favorites`;

        driver.tapNode(star);
        await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, expectedDesc),
            { description: `favorite star to change to "${expectedDesc}"`, timeoutMs: 10_000 }
        );
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: sessionCookie,
            channelName,
            expectedFavorite,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, expectedDesc) === null) {
            throw new Error(`Favorite star for "${channelName}" did not stay toggled after saving`);
        }
        favoriteChannelName = channelName;
    });

    await harness.step('play-channel', async (ctx) => {
        if (favoriteChannelName === '') {
            throw new Error('No channel was selected in the favorite toggle step');
        }
        const { node: channelCard } = await driver.waitFor(
            (nodes) => findNodeByText(nodes, favoriteChannelName),
            { description: `channel "${favoriteChannelName}" in the channel list`, timeoutMs: 10_000 }
        );
        driver.tapNode(channelCard);
        await driver.waitFor(
            (nodes) => {
                const errorNode = findPlayerError(nodes);
                if (errorNode !== null) {
                    throw new Error(`Playback failed: ${errorNode.text}`);
                }
                const exitNode = findNodeByDesc(nodes, 'Exit player');
                const channelLabel = findNodeByText(nodes, favoriteChannelName);
                return exitNode !== null && channelLabel !== null ? exitNode : null;
            },
            { description: `player screen for "${favoriteChannelName}"`, timeoutMs: 30_000 }
        );
        await ctx.capture('playing');
        await waitForControlsToHide(driver);
        const frameTimeoutMs = backend.mode === 'local-fake-tuner'
            ? PLAYBACK_FAKE_TIMEOUT_MS
            : PLAYBACK_REAL_TIMEOUT_MS;
        await waitForVideoAdvance(driver, frameTimeoutMs);
        await sleep(2_000);
        const snapshot = await driver.dumpUi();
        const errorAfter = findPlayerError(snapshot.nodes);
        if (errorAfter !== null) {
            throw new Error(`Playback failed after starting: ${errorAfter.text}`);
        }
        if (driver.getPid() === null) {
            throw new Error('App process exited while playing the channel');
        }
        const playbackLog = driver.captureLogcat();
        if (/ExoPlaybackException|Playback error/.test(playbackLog)) {
            throw new Error('Playback error was reported in logcat during playback');
        }
        if (backend.fakeTuner) {
            const channel = backend.channels.find((item) => item.guideName === favoriteChannelName);
            if (channel === undefined) {
                throw new Error(`Channel "${favoriteChannelName}" was not in the seeded fixture`);
            }
            const expectedPath = `/auto/v${channel.guideNumber}`;
            if (!backend.tunerRequests.includes(expectedPath)) {
                throw new Error(
                    `Fake tuner did not receive stream request ${expectedPath}; requests: ${backend.tunerRequests.join(', ') || 'none'}`
                );
            }
        }
    });

    await harness.step('return-to-channel-list', async () => {
        driver.keyevent('KEYCODE_BACK');
        const exit = await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Stop') ?? findNodeByText(nodes, 'Show hidden'),
            { description: 'player exit dialog or channel list', timeoutMs: 10_000 }
        );
        if (exit.node.text === 'Stop') {
            driver.tapNode(exit.node);
        }
        await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Show hidden'),
            { description: 'channel list after leaving the player', timeoutMs: 15_000 }
        );
        if (favoriteChannelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Hide ${favoriteChannelName}`) === null) {
            throw new Error(`Channel list did not restore "${favoriteChannelName}" after leaving the player`);
        }
    });

    await harness.step('hide-channel', async () => {
        if (favoriteChannelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        const { node: hideButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, `Hide ${favoriteChannelName}`),
            { description: `hide button for "${favoriteChannelName}"` }
        );
        driver.tapNode(hideButton);
        await driver.waitFor(
            (nodes) => {
                if (findNodeByDesc(nodes, `Hide ${favoriteChannelName}`) !== null
                    || findNodeByDesc(nodes, `Unhide ${favoriteChannelName}`) !== null
                    || findNode(nodes, (node) => node.text === favoriteChannelName) !== null) {
                    return null;
                }
                return findNodeByText(nodes, 'Show hidden');
            },
            { description: `"${favoriteChannelName}" to leave the visible channel list`, timeoutMs: 10_000 }
        );
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: sessionCookie,
            channelName: favoriteChannelName,
            expectedHidden: true,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Unhide ${favoriteChannelName}`) !== null
            || findNode(snapshot.nodes, (node) => node.text === favoriteChannelName) !== null) {
            throw new Error(`Hidden channel "${favoriteChannelName}" stayed in the visible list`);
        }
    });

    await harness.step('reveal-hidden-channel', async (ctx) => {
        const { node: showHidden } = await driver.waitFor(
            (nodes) => findNodeByText(nodes, 'Show hidden'),
            { description: 'Show hidden toggle' }
        );
        driver.tapNode(showHidden);
        await driver.waitFor(
            (nodes) => {
                if (findNodeByDesc(nodes, `Unhide ${favoriteChannelName}`) === null
                    || findNodeByText(nodes, 'Hidden channels') === null) {
                    return null;
                }
                return findNode(nodes, (node) => node.text === favoriteChannelName);
            },
            { description: `hidden channels section to show "${favoriteChannelName}"`, timeoutMs: 10_000 }
        );
        await ctx.capture('hidden-section');
    });

    await harness.step('unhide-channel', async (ctx) => {
        const { node: unhideButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, `Unhide ${favoriteChannelName}`),
            { description: `unhide button for "${favoriteChannelName}"` }
        );
        driver.tapNode(unhideButton);
        await driver.waitFor(
            (nodes) => {
                if (findNodeByDesc(nodes, `Unhide ${favoriteChannelName}`) !== null
                    || findNodeByDesc(nodes, `Hide ${favoriteChannelName}`) === null) {
                    return null;
                }
                return findNode(nodes, (node) => node.text === favoriteChannelName);
            },
            { description: `"${favoriteChannelName}" to return to the visible channel list`, timeoutMs: 10_000 }
        );
        await waitForServerPreferences({
            hostUrl: backend.hostUrl,
            cookie: sessionCookie,
            channelName: favoriteChannelName,
            expectedHidden: false,
        });
        const snapshot = await driver.dumpUi();
        if (findNodeByDesc(snapshot.nodes, `Hide ${favoriteChannelName}`) === null) {
            throw new Error(`Unhidden channel "${favoriteChannelName}" did not stay in the visible list`);
        }
        await ctx.capture('restored-visible-list');
    });

    await harness.step('search-channel-by-number', async (ctx) => {
        const before = await driver.dumpUi();
        const channelNames = visibleChannelNames(before.nodes);
        if (channelNames.length === 0) {
            throw new Error('No visible channel rows were found before searching by number');
        }
        const fixture = backend.channels.find((channel) => channel.guideName === favoriteChannelName);
        const searchNumber = fixture?.guideNumber
            ?? findChannelNumberInNodes(before.nodes, favoriteChannelName);
        if (searchNumber === '') {
            throw new Error(`Could not determine the channel number for "${favoriteChannelName}"`);
        }
        await enterSearchQuery(driver, searchNumber);
        await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, `Hide ${favoriteChannelName}`),
            {
                description: `search result for "${favoriteChannelName}" by number "${searchNumber}"`,
                timeoutMs: 10_000,
            }
        );
        await ctx.capture('search-by-number');
        await clearSearchQuery(driver, searchNumber);
        await driver.waitFor(
            (nodes) => channelNames.every((name) => findNodeByDesc(nodes, `Hide ${name}`) !== null)
                ? findNodeByText(nodes, 'Show hidden')
                : null,
            { description: 'full channel list after clearing the number search', timeoutMs: 10_000 }
        );
        await ctx.capture('restored-after-number-search');
    });

    await harness.step('search-channel-by-name', async (ctx) => {
        const before = await driver.dumpUi();
        const channelNames = visibleChannelNames(before.nodes);
        if (channelNames.length === 0) {
            throw new Error('No visible channel rows were found before searching by name');
        }
        await enterSearchQuery(driver, favoriteChannelName);
        await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, `Hide ${favoriteChannelName}`),
            {
                description: `search result for "${favoriteChannelName}" by name`,
                timeoutMs: 10_000,
            }
        );
        await ctx.capture('search-by-name');
        await clearSearchQuery(driver, favoriteChannelName);
        await driver.waitFor(
            (nodes) => channelNames.every((name) => findNodeByDesc(nodes, `Hide ${name}`) !== null)
                ? findNodeByText(nodes, 'Show hidden')
                : null,
            { description: 'full channel list after clearing the name search', timeoutMs: 10_000 }
        );
        await ctx.capture('restored-after-name-search');
    });

    await harness.step('account-display', async (ctx) => {
        const { node: accountButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, 'Account'),
            { description: 'Account toolbar action' }
        );
        driver.tapNode(accountButton);
        await driver.waitFor(
            (nodes) => {
                const serverName = findNodeByText(nodes, SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const username = findNodeByText(nodes, backend.username);
                return serverName !== null && serverUrl !== null && username !== null
                    ? username
                    : null;
            },
            {
                description: `account screen showing "${SERVER_NAME}", "${backend.appUrl}", and "${backend.username}"`,
                timeoutMs: 10_000,
            }
        );
        await ctx.capture('account-screen');
        const { node: backButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, 'Navigate back'),
            { description: 'account screen back button' }
        );
        driver.tapNode(backButton);
        await driver.waitFor(
            (nodes) => {
                if (findNodeByText(nodes, 'Your Servers') !== null) {
                    return null;
                }
                return findNodeByDesc(nodes, `Hide ${favoriteChannelName}`);
            },
            { description: 'channel list after returning from the account screen', timeoutMs: 10_000 }
        );
        await ctx.capture('back-to-channel-list');
    });

    if (backend.mode === 'external-server') {
        process.stdout.write(
            'Skipping offline cache and final sign-out steps: the harness cannot stop an external '
            + '--server-url server to trigger the offline reload.\n'
        );
        return;
    }

    await harness.step('offline-cache-reload', async (ctx) => {
        if (favoriteChannelName === '') {
            throw new Error('No channel name was captured in the favorite toggle step');
        }
        const before = await driver.dumpUi();
        const cachedChannelNames = visibleChannelNames(before.nodes);
        if (cachedChannelNames.length === 0) {
            throw new Error('No channel rows were visible before stopping the server');
        }
        const favoriteControl = findNode(
            before.nodes,
            (node) => node.desc === `Add ${favoriteChannelName} to favorites`
                || node.desc === `Remove ${favoriteChannelName} from favorites`
        );
        if (favoriteControl === null) {
            throw new Error(`Favorite control for "${favoriteChannelName}" was not visible before going offline`);
        }
        const favoriteControlDesc = favoriteControl.desc;
        const hideControlDesc = `Hide ${favoriteChannelName}`;
        if (findNodeByDesc(before.nodes, hideControlDesc) === null) {
            throw new Error(`Hide control for "${favoriteChannelName}" was not visible before going offline`);
        }

        await backend.stop();

        const { node: refreshButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, 'Refresh channels'),
            { description: 'Refresh channels action' }
        );
        driver.tapNode(refreshButton);

        const { snapshot: offlineSnapshot } = await driver.waitFor(
            (nodes) => {
                const notice = findNodeByText(nodes, OFFLINE_NOTICE_TEXT);
                if (notice === null) {
                    return null;
                }
                return cachedChannelNames.every(
                    (name) => findNode(nodes, (node) => node.text === name) !== null
                )
                    ? notice
                    : null;
            },
            {
                description: `offline notice with cached channels (${cachedChannelNames.join(', ')})`,
                timeoutMs: OFFLINE_RELOAD_TIMEOUT_MS,
            }
        );

        const controlDescs = [
            ...new Set(preferenceControlNodes(offlineSnapshot.nodes).map((node) => node.desc)),
        ];
        if (!controlDescs.includes(favoriteControlDesc) || !controlDescs.includes(hideControlDesc)) {
            throw new Error(
                `Offline channel list did not show the expected controls for "${favoriteChannelName}" `
                + `(found: ${controlDescs.join(', ') || 'none'})`
            );
        }
        const enabledControls = controlDescs.filter(
            (desc) => !controlMarkedDisabled(offlineSnapshot.xml, desc)
        );
        if (enabledControls.length > 0) {
            throw new Error(
                `Offline preference controls were not marked disabled: ${enabledControls.join(', ')}`
            );
        }

        await ctx.capture('offline-cached-channels');

        const beforeTapNames = visibleChannelNames(offlineSnapshot.nodes);
        const beforeTapSignature = preferenceControlSignature(offlineSnapshot.nodes);
        const favoriteTarget = findNodeByDesc(offlineSnapshot.nodes, favoriteControlDesc);
        const hideTarget = findNodeByDesc(offlineSnapshot.nodes, hideControlDesc);
        if (favoriteTarget === null || hideTarget === null) {
            throw new Error('Offline preference controls disappeared before the tap check');
        }
        driver.tapNode(favoriteTarget);
        await sleep(250);
        driver.tapNode(hideTarget);
        await sleep(750);
        const afterTap = await driver.dumpUi();
        if (findNodeByText(afterTap.nodes, OFFLINE_NOTICE_TEXT) === null) {
            throw new Error('Offline channel list was not shown after tapping disabled preference controls');
        }
        if (visibleChannelNames(afterTap.nodes).join('|') !== beforeTapNames.join('|')) {
            throw new Error('Tapping disabled preference controls changed the offline channel list');
        }
        if (preferenceControlSignature(afterTap.nodes) !== beforeTapSignature) {
            throw new Error('Tapping disabled preference controls changed favorite/hidden marks');
        }
        await ctx.capture('offline-controls-unchanged');
    });

    await harness.step('final-sign-out-navigation', async (ctx) => {
        const { node: accountButton } = await driver.waitFor(
            (nodes) => findNodeByDesc(nodes, 'Account'),
            { description: 'Account toolbar action on the offline channel list' }
        );
        driver.tapNode(accountButton);
        const { node: signOutButton } = await driver.waitFor(
            (nodes) => {
                const serverName = findNodeByText(nodes, SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const username = findNodeByText(nodes, backend.username);
                const signOut = findNodeByText(nodes, 'Sign out');
                return serverName !== null && serverUrl !== null && username !== null && signOut !== null
                    ? signOut
                    : null;
            },
            {
                description: `account screen showing "${SERVER_NAME}", "${backend.appUrl}", and "${backend.username}" with Sign out`,
                timeoutMs: 10_000,
            }
        );
        await ctx.capture('offline-account-screen');
        driver.tapNode(signOutButton);

        const { snapshot: serverListSnapshot } = await driver.waitFor(
            (nodes) => {
                if (findNodeByText(nodes, 'Your Servers') === null) {
                    return null;
                }
                if (findNodeByText(nodes, OFFLINE_NOTICE_TEXT) !== null
                    || findNodeByText(nodes, 'Show hidden') !== null) {
                    return null;
                }
                const serverCard = findNode(nodes, (node) => node.text === SERVER_NAME);
                const serverUrl = findNodeByText(nodes, backend.appUrl);
                const pending = findNodeByText(nodes, 'Pending');
                if (serverCard === null || serverUrl === null || pending === null) {
                    return null;
                }
                if (findNodeByText(nodes, 'Authenticated') !== null) {
                    return null;
                }
                if (findNode(nodes, (node) => node.text.includes(backend.username)) !== null) {
                    return null;
                }
                return pending;
            },
            {
                description: `server list showing "${SERVER_NAME}" as Pending after Sign out`,
                timeoutMs: 15_000,
            }
        );
        await ctx.capture('post-sign-out-server-list');
        if (findNodeByText(serverListSnapshot.nodes, 'Pending') === null) {
            throw new Error(`Server "${SERVER_NAME}" was not shown as Pending after Sign out`);
        }
    });
}

async function main(): Promise<void> {
    let options: CliOptions;
    try {
        options = parseArgs(process.argv.slice(2));
    } catch (error) {
        process.stderr.write(`${errorMessage(error)}\n`);
        process.exitCode = 1;
        return;
    }
    if (options.help) {
        process.stdout.write(`${usage()}\n`);
        return;
    }

    const startedAt = new Date();
    const runDir = options.runDir === undefined
        ? join(ANDROID_DIR, 'build/android-harness/runs', timestampForDirectory(startedAt))
        : resolvePath(options.runDir);
    await mkdir(runDir, { recursive: true });
    const harness = new Harness(runDir);
    const mode = options.serverUrl !== undefined
        ? 'external-server'
        : options.realTuner ? 'local-real-tuner' : 'local-fake-tuner';

    let status: 'PASS' | 'FAIL' = 'PASS';
    let failureMessage: string | undefined;
    let tools: AndroidTools | null = null;
    let emulator: EmulatorState | null = null;
    let backend: BackendContext | null = null;

    process.stdout.write(`Android test harness — artifacts: ${runDir}\n`);

    try {
        tools = resolveAndroidTools();
        process.stdout.write(`Ensuring Android emulator (AVD: ${options.avd})...\n`);
        emulator = await ensureEmulator({
            tools,
            avd: options.avd,
            logPath: join(runDir, 'emulator.log'),
        });
        process.stdout.write(`Using emulator ${emulator.serial}${emulator.started ? ' (started)' : ''}\n`);

        if (!options.skipBuild) {
            process.stdout.write('Building and installing debug APK...\n');
            buildAndInstall({
                tools,
                serial: emulator.serial,
                outputPath: join(runDir, 'gradle-install.log'),
            });
        }

        if (options.serverUrl !== undefined) {
            const username = options.username ?? process.env.HD_HOMEY_HARNESS_USERNAME ?? '';
            const password = options.password ?? process.env.HD_HOMEY_HARNESS_PASSWORD ?? '';
            if (username === '' || password === '') {
                throw new Error(
                    '--server-url requires --username and --password (or HD_HOMEY_HARNESS_USERNAME and '
                    + 'HD_HOMEY_HARNESS_PASSWORD) so the harness can authorize the device pairing code'
                );
            }
            process.stdout.write('Checking external HD Homey server...\n');
            backend = await connectExternalBackend({
                appUrl: options.serverUrl,
                username,
                password,
            });
        } else if (options.realTuner) {
            process.stdout.write('Starting local HD Homey server with configured real tuner...\n');
            backend = await startLocalBackend({ realTunerAddress: readRealTunerAddress() });
        } else {
            process.stdout.write('Starting local HD Homey server with temporary database and fake tuner...\n');
            backend = await startLocalBackend({});
        }
        process.stdout.write(`HD Homey server ready at ${backend.appUrl}\n`);
        if (backend.preferredChannel !== null) {
            process.stdout.write(`Playable real-tuner channel selected for playback: ${backend.preferredChannel}\n`);
        }
        if (backend.mode === 'local-real-tuner') {
            process.stdout.write(
                backend.transcodingEnabled
                    ? 'HLS transcoding fallback enabled (FFmpeg found).\n'
                    : 'HLS transcoding fallback unavailable (FFmpeg not found).\n'
            );
        }

        const component = resolveLauncherActivity(tools.adbPath, emulator.serial);
        const driver = new AndroidDriver({
            adbPath: tools.adbPath,
            serial: emulator.serial,
            packageName: APP_PACKAGE,
        });
        harness.driver = driver;

        await runSteps({ harness, driver, backend, component, runDir });
    } catch (error) {
        status = 'FAIL';
        failureMessage = errorMessage(error);
        if (!(error instanceof StepFailure)) {
            process.stdout.write(`FAIL setup — ${failureMessage}\n`);
        }
    } finally {
        if (backend !== null) {
            await writeFile(join(runDir, 'server.log'), `${backend.logs()}\n`).catch(() => undefined);
        }
        try {
            await backend?.stop();
        } catch (error) {
            process.stdout.write(`Warning: backend cleanup failed — ${errorMessage(error)}\n`);
        }
        if (tools !== null && emulator !== null && emulator.started && !options.keepEmulator) {
            process.stdout.write(`Stopping emulator ${emulator.serial}...\n`);
            spawnSync(tools.adbPath, ['-s', emulator.serial, 'emu', 'kill'], {
                encoding: 'utf8',
                timeout: 15_000,
            });
        }

        const report = {
            feature: '018-android-test-harness',
            result: status,
            mode,
            appUrl: backend?.appUrl ?? options.serverUrl ?? null,
            preferredChannel: backend?.preferredChannel ?? null,
            transcodingEnabled: backend?.transcodingEnabled ?? false,
            startedAt: startedAt.toISOString(),
            durationMs: Date.now() - startedAt.getTime(),
            error: failureMessage ?? null,
            steps: harness.steps,
        };
        await writeFile(join(runDir, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`);
        const reportLines = [
            `Android test harness: ${status}`,
            `Mode: ${mode}`,
            `Artifacts: ${runDir}`,
            ...harness.steps.map((step) => {
                const suffix = step.message === undefined || step.message === ''
                    ? ''
                    : ` — ${step.message}`;
                return `${step.status} ${String(step.index).padStart(2, '0')} ${step.name} (${step.durationMs}ms)${suffix}`;
            }),
            ...(failureMessage === undefined ? [] : [`Error: ${failureMessage}`]),
        ];
        await writeFile(join(runDir, 'report.txt'), `${reportLines.join('\n')}\n`);
        process.stdout.write(`\nResult: ${status}\n`);
        process.stdout.write(`Report: ${join(runDir, 'report.txt')}\n`);
        if (status !== 'PASS') {
            process.exitCode = 1;
        }
    }
}

void main();
