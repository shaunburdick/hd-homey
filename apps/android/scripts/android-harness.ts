import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AndroidDriver, errorMessage as adbErrorMessage } from './harness/adb';
import { errorMessage, readRealTunerAddress } from './harness/server';
import { runTvScenarios } from './harness/scenarios';
import type { ScenarioRunResult } from './harness/scenarios';
import {
    selectEmulatorSerial,
    hasTvFeatures,
    isTelevisionUiMode,
    DEFAULT_TV_AVD,
    DEFAULT_TOUCH_AVD,
    TV_AVD_SETUP_HINT,
} from './harness/emulator';
import type { InputMode } from './harness/adb';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ANDROID_DIR = resolvePath(SCRIPT_DIR, '..');

const APP_PACKAGE = 'com.hdhomey.app.debug';
const DEFAULT_SDK_ROOT = '/opt/android-sdk';
const EMULATOR_DEVICE_TIMEOUT_MS = 60_000;
const EMULATOR_BOOT_TIMEOUT_MS = 180_000;
const BUILD_TIMEOUT_MS = 600_000;
const MAX_BUILD_TAIL = 800;

interface CliOptions {
    serverUrl?: string;
    username?: string;
    password?: string;
    avd: string;
    mode: InputMode;
    runDir?: string;
    apk?: string;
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
        '  --avd <name>         AVD to boot when no emulator is running',
        `                       (default: ${DEFAULT_TV_AVD} for tv mode, ${DEFAULT_TOUCH_AVD} for touch mode)`,
        '  --mode tv|touch      Input/device mode (default: tv; tv drives only TV Remote keys on Android TV)',
        '  --apk <path>         Install and test this APK instead of building the debug app',
        '  --run-dir <path>     Directory for this run\'s artifacts (default: apps/android/build/android-harness/runs/<timestamp>)',
        '  --skip-build         Skip Gradle build/install (use the already-installed APK)',
        '  --keep-emulator      Leave an emulator running if the harness started it',
        '  --real-tuner         Use harness.tuner.address from untracked local.properties for real channels',
        '  --help               Show this help',
        '',
        'TV AVD setup:',
        TV_AVD_SETUP_HINT,
        '',
        'Pairing credentials for --server-url can also be set with',
        'HD_HOMEY_HARNESS_USERNAME and HD_HOMEY_HARNESS_PASSWORD.',
    ].join('\n');
}

function parseArgs(argv: string[]): CliOptions {
    let mode: InputMode = 'tv';
    let explicitAvd: string | undefined;
    const options: Partial<CliOptions> & Pick<CliOptions, 'mode' | 'skipBuild' | 'keepEmulator' | 'realTuner' | 'help'> = {
        mode,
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
                explicitAvd = next();
                break;
            case '--mode': {
                const value = next();
                if (value !== 'tv' && value !== 'touch') {
                    throw new Error(`Unknown mode: ${value}. Expected "tv" or "touch".`);
                }
                mode = value;
                options.mode = value;
                break;
            }
            case '--run-dir':
                options.runDir = next();
                break;
            case '--apk':
                options.apk = next();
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
    return {
        ...options,
        mode,
        avd: explicitAvd ?? (mode === 'tv' ? DEFAULT_TV_AVD : DEFAULT_TOUCH_AVD),
    } as CliOptions;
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

function assertTvTarget(tools: AndroidTools, serial: string): void {
    const features = spawnSync(tools.adbPath, ['-s', serial, 'shell', 'pm', 'list', 'features'], {
        encoding: 'utf8',
        timeout: 15_000,
    });
    if (features.status !== 0 || !hasTvFeatures(features.stdout ?? '')) {
        throw new Error(
            `Target ${serial} is not an Android TV device (leanback/television features missing).\n${TV_AVD_SETUP_HINT}`
        );
    }
    const uiMode = spawnSync(tools.adbPath, ['-s', serial, 'shell', 'dumpsys', 'uimode'], {
        encoding: 'utf8',
        timeout: 15_000,
    });
    if (uiMode.status !== 0 || !isTelevisionUiMode(uiMode.stdout ?? '')) {
        throw new Error(
            `Target ${serial} is not in Android TV UI mode.\n${TV_AVD_SETUP_HINT}`
        );
    }
    const ime = spawnSync(tools.adbPath, ['-s', serial, 'shell', 'ime', 'list', '-s'], {
        encoding: 'utf8',
        timeout: 15_000,
    });
    if (ime.status !== 0 || (ime.stdout ?? '').trim() === '') {
        throw new Error(
            `No enabled Android TV on-screen keyboard (IME) found on ${serial}; enable/configure the TV IME in the TV AVD.`
        );
    }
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

function resolveAapt2(sdkRoot: string): string {
    const buildTools = join(sdkRoot, 'build-tools');
    if (!existsSync(buildTools)) {
        throw new Error(`Android build-tools not found at ${buildTools}`);
    }
    const versions = readdirSync(buildTools)
        .filter((entry) => existsSync(join(buildTools, entry, 'aapt2')))
        .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
    if (versions.length === 0) {
        throw new Error(`aapt2 not found under ${buildTools}`);
    }
    return join(buildTools, versions[0], 'aapt2');
}

function resolveApkPackage(tools: AndroidTools, apkPath: string): string {
    const aapt2 = resolveAapt2(tools.sdkRoot);
    const result = spawnSync(aapt2, ['dump', 'badging', apkPath], {
        encoding: 'utf8',
        timeout: 30_000,
        maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error !== undefined) {
        throw new Error(`aapt2 dump badging failed: ${result.error.message}`);
    }
    if (result.status !== 0) {
        throw new Error(`aapt2 dump badging failed: ${(result.stderr ?? '').slice(-800)}`);
    }
    const match = /package: name='([^']+)'/.exec(result.stdout ?? '');
    if (match === null) {
        throw new Error(`Could not determine package name from ${apkPath}`);
    }
    return match[1];
}

function installApkFile(tools: AndroidTools, serial: string, apkPath: string): void {
    const result = spawnSync(tools.adbPath, ['-s', serial, 'install', '-r', apkPath], {
        encoding: 'utf8',
        timeout: 120_000,
        maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error !== undefined) {
        throw new Error(`adb install failed: ${result.error.message}`);
    }
    if (result.status !== 0) {
        throw new Error(`adb install failed (exit ${result.status}): ${(result.stderr ?? result.stdout ?? '').slice(-800)}`);
    }
}

function resolveLauncherActivity(
    adbPath: string,
    serial: string,
    category: string = 'android.intent.category.LAUNCHER',
    packageName: string = APP_PACKAGE
): string {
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
            category,
            packageName,
        ],
        { encoding: 'utf8', timeout: 15_000 }
    );
    if (result.error !== undefined) {
        throw new Error(`Could not resolve launcher activity: ${result.error.message}`);
    }
    const lines = (result.stdout ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    const component = lines.find((line) => line.includes('/'));
    if (component === undefined) {
        throw new Error(`Could not resolve a launcher activity for ${packageName}`);
    }
    return component;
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

    let status: 'PASS' | 'FAIL' = 'PASS';
    let failureMessage: string | undefined;
    let tools: AndroidTools | null = null;
    let emulator: EmulatorState | null = null;
    let driver: AndroidDriver | null = null;
    let scenarioResult: ScenarioRunResult | null = null;
    let serverMode: 'local' | 'external' | 'real-tuner' = 'local';
    let packageName = APP_PACKAGE;
    let signedApkMode = false;

    process.stdout.write(`Android test harness — artifacts: ${runDir}\n`);

    try {
        tools = resolveAndroidTools();
        process.stdout.write(`Ensuring Android emulator (AVD: ${options.avd}, mode: ${options.mode})...\n`);
        emulator = await ensureEmulator({
            tools,
            avd: options.avd,
            logPath: join(runDir, 'emulator.log'),
        });
        process.stdout.write(`Using emulator ${emulator.serial}${emulator.started ? ' (started)' : ''}\n`);
        if (options.mode === 'tv') {
            assertTvTarget(tools, emulator.serial);
            process.stdout.write('Verified Android TV target (leanback features, television UI mode, enabled TV IME).\n');
        }

        if (options.apk !== undefined) {
            const apkPath = resolvePath(options.apk);
            if (!existsSync(apkPath)) {
                throw new Error(`APK not found: ${apkPath}`);
            }
            packageName = resolveApkPackage(tools, apkPath);
            signedApkMode = !packageName.endsWith('.debug');
            process.stdout.write(`Installing supplied APK ${apkPath} (package ${packageName})...\n`);
            installApkFile(tools, emulator.serial, apkPath);
        } else if (!options.skipBuild) {
            process.stdout.write('Building and installing debug APK...\n');
            buildAndInstall({
                tools,
                serial: emulator.serial,
                outputPath: join(runDir, 'gradle-install.log'),
            });
        }

        let external: { appUrl: string; username: string; password: string } | undefined;
        let realTunerAddress: string | undefined;
        if (options.serverUrl !== undefined) {
            const username = options.username ?? process.env.HD_HOMEY_HARNESS_USERNAME ?? '';
            const password = options.password ?? process.env.HD_HOMEY_HARNESS_PASSWORD ?? '';
            if (username === '' || password === '') {
                throw new Error(
                    '--server-url requires --username and --password (or HD_HOMEY_HARNESS_USERNAME and '
                    + 'HD_HOMEY_HARNESS_PASSWORD) so the harness can authorize the device pairing code'
                );
            }
            serverMode = 'external';
            external = { appUrl: options.serverUrl, username, password };
        } else if (options.realTuner) {
            serverMode = 'real-tuner';
            realTunerAddress = readRealTunerAddress();
        }

        const launcherCategory = options.mode === 'tv'
            ? 'android.intent.category.LEANBACK_LAUNCHER'
            : 'android.intent.category.LAUNCHER';
        const component = resolveLauncherActivity(
            tools.adbPath,
            emulator.serial,
            launcherCategory,
            packageName
        );
        driver = new AndroidDriver({
            adbPath: tools.adbPath,
            serial: emulator.serial,
            packageName,
            mode: options.mode,
        });
        harness.driver = driver;

        process.stdout.write(
            `Running ${options.mode === 'tv' ? 'TV Remote-only' : 'touch'} harness against ${packageName} `
            + `(server mode: ${serverMode}${signedApkMode ? ', signed APK' : ''})...\n`
        );
        scenarioResult = await runTvScenarios({
            harness,
            driver,
            component,
            runDir,
            packageName,
            serverMode,
            external,
            realTunerAddress,
            signedApkMode,
        });
    } catch (error) {
        status = 'FAIL';
        failureMessage = errorMessage(error);
        if (!(error instanceof StepFailure)) {
            process.stdout.write(`FAIL setup — ${failureMessage}\n`);
        }
    } finally {
        if (driver !== null) {
            await writeFile(join(runDir, 'input.log'), `${driver.inputLog().join('\n')}\n`)
                .catch(() => undefined);
        }
        if (scenarioResult !== null && scenarioResult.primaryServerLogs !== '') {
            await writeFile(join(runDir, 'server.log'), scenarioResult.primaryServerLogs)
                .catch(() => undefined);
        }
        if (tools !== null && emulator !== null && emulator.started && !options.keepEmulator) {
            process.stdout.write(`Stopping emulator ${emulator.serial}...\n`);
            spawnSync(tools.adbPath, ['-s', emulator.serial, 'emu', 'kill'], {
                encoding: 'utf8',
                timeout: 15_000,
            });
        }

        const primaryBackend = scenarioResult?.primaryBackend ?? null;
        const report = {
            feature: '018-android-test-harness',
            result: status,
            mode: serverMode,
            inputMode: options.mode,
            packageName,
            signedApkMode,
            appUrl: primaryBackend?.appUrl ?? options.serverUrl ?? null,
            preferredChannel: primaryBackend?.preferredChannel ?? null,
            transcodingEnabled: primaryBackend?.transcodingEnabled ?? false,
            skippedScenarios: scenarioResult?.skippedScenarios ?? [],
            startedAt: startedAt.toISOString(),
            durationMs: Date.now() - startedAt.getTime(),
            error: failureMessage ?? null,
            steps: harness.steps,
        };
        await writeFile(join(runDir, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`);
        const reportLines = [
            `Android test harness: ${status}`,
            `Mode: ${serverMode} (input: ${options.mode}, package: ${packageName})`,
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
