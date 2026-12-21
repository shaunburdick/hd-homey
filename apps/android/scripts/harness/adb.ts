import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

export interface UiNode {
    text: string;
    desc: string;
    className: string;
    packageName: string;
    clickable: boolean;
    focusable: boolean;
    focused: boolean;
    bounds: { left: number; top: number; right: number; bottom: number };
}

export interface UiSnapshot {
    xml: string;
    nodes: UiNode[];
}

export interface WaitOptions {
    description: string;
    timeoutMs?: number;
    intervalMs?: number;
    requireAlive?: boolean;
}

export interface WaitResult {
    node: UiNode;
    snapshot: UiSnapshot;
}

const DEFAULT_WAIT_MS = 15_000;
const DEFAULT_POLL_MS = 500;
const ADB_TIMEOUT_MS = 30_000;
const ADB_TRANSPORT_ATTEMPTS = 3;
const ADB_WAIT_DEVICE_MS = 20_000;
// adb reports transient transport loss with these messages while the
// emulator process itself stays alive (seen on CI runners: the device
// shows as offline for a few seconds, then reconnects on its own).
const ADB_TRANSPORT_ERROR = /device offline|device .* not found|no devices\/emulators found/;
const MAX_LOGCAT_CHARS = 400_000;
const MAX_ERROR_TAIL = 600;
const MAX_VISIBLE_NODES = 30;
const SCREENSHOT_MAX_BUFFER = 64 * 1024 * 1024;

function sleep(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function decodeXml(value: string): string {
    return value
        .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function parseBounds(value: string): UiNode['bounds'] {
    const match = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(value);
    if (match === null) {
        return { left: 0, top: 0, right: 0, bottom: 0 };
    }
    return {
        left: Number(match[1]),
        top: Number(match[2]),
        right: Number(match[3]),
        bottom: Number(match[4]),
    };
}

export function parseUiXml(xml: string): UiNode[] {
    const nodes: UiNode[] = [];
    const nodePattern = /<node\b([^>]*?)\/?>/g;
    let nodeMatch = nodePattern.exec(xml);
    while (nodeMatch !== null) {
        const attributes: Record<string, string> = {};
        const attributePattern = /([\w-]+)="([^"]*)"/g;
        let attributeMatch = attributePattern.exec(nodeMatch[1]);
        while (attributeMatch !== null) {
            attributes[attributeMatch[1]] = decodeXml(attributeMatch[2]);
            attributeMatch = attributePattern.exec(nodeMatch[1]);
        }
        nodes.push({
            text: attributes.text ?? '',
            desc: attributes['content-desc'] ?? '',
            className: attributes.class ?? '',
            packageName: attributes.package ?? '',
            clickable: attributes.clickable === 'true',
            focusable: attributes.focusable === 'true',
            focused: attributes.focused === 'true',
            bounds: parseBounds(attributes.bounds ?? ''),
        });
        nodeMatch = nodePattern.exec(xml);
    }
    return nodes;
}

export function findNode(nodes: UiNode[], predicate: (node: UiNode) => boolean): UiNode | null {
    return nodes.find(predicate) ?? null;
}

export function findNodeByText(nodes: UiNode[], text: string): UiNode | null {
    return findNode(nodes, (node) => node.text === text);
}

export function findNodeByDesc(nodes: UiNode[], desc: string): UiNode | null {
    return findNode(nodes, (node) => node.desc === desc);
}

export function centerOf(node: UiNode): { x: number; y: number } {
    return {
        x: Math.round((node.bounds.left + node.bounds.right) / 2),
        y: Math.round((node.bounds.top + node.bounds.bottom) / 2),
    };
}

export function summarizeUi(nodes: UiNode[], packageName: string): string {
    const labels: string[] = [];
    for (const node of nodes) {
        if (node.packageName !== '' && node.packageName !== packageName) {
            continue;
        }
        const label = node.text !== '' ? node.text : node.desc;
        if (label === '') {
            continue;
        }
        const compact = label.replace(/\s+/g, ' ').trim().slice(0, 100);
        if (!labels.includes(compact)) {
            labels.push(compact);
        }
        if (labels.length >= MAX_VISIBLE_NODES) {
            break;
        }
    }
    return labels.length === 0 ? '(no text nodes)' : labels.join(' | ');
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export type InputMode = 'tv' | 'touch';

export interface AndroidDriverOptions {
    adbPath: string;
    serial: string;
    packageName?: string;
    mode?: InputMode;
}

const TV_REMOTE_KEYS = new Set([
    'KEYCODE_DPAD_UP',
    'KEYCODE_DPAD_DOWN',
    'KEYCODE_DPAD_LEFT',
    'KEYCODE_DPAD_RIGHT',
    'KEYCODE_DPAD_CENTER',
    'KEYCODE_BACK',
]);

export class AndroidDriver {
    readonly serial: string;
    readonly packageName: string;
    readonly mode: InputMode;
    private readonly adbPath: string;
    private readonly inputCommands: string[] = [];

    constructor(options: AndroidDriverOptions) {
        this.adbPath = options.adbPath;
        this.serial = options.serial;
        this.packageName = options.packageName ?? 'com.hdhomey.app.debug';
        this.mode = options.mode ?? 'touch';
    }

    get isTvMode(): boolean {
        return this.mode === 'tv';
    }

    inputLog(): string[] {
        return [...this.inputCommands];
    }

    private adb(args: string[], timeoutMs = ADB_TIMEOUT_MS): { status: number; stdout: string; stderr: string } {
        const result = spawnSync(this.adbPath, ['-s', this.serial, ...args], {
            encoding: 'utf8',
            timeout: timeoutMs,
            maxBuffer: SCREENSHOT_MAX_BUFFER,
        });
        if (result.error !== undefined) {
            throw new Error(`adb ${args[0] ?? ''} failed: ${result.error.message}`);
        }
        return {
            status: result.status ?? -1,
            stdout: result.stdout ?? '',
            stderr: result.stderr ?? '',
        };
    }

    private adbOk(args: string[], timeoutMs = ADB_TIMEOUT_MS): string {
        const result = this.adb(args, timeoutMs);
        if (result.status !== 0) {
            const output = `${result.stderr}${result.stdout}`.trim();
            throw new Error(
                `adb ${args.join(' ')} failed (exit ${result.status}): ${output.slice(-MAX_ERROR_TAIL)}`
            );
        }
        return result.stdout;
    }

    private adbBuffer(args: string[], timeoutMs = ADB_TIMEOUT_MS): Buffer {
        const result = spawnSync(this.adbPath, ['-s', this.serial, ...args], {
            timeout: timeoutMs,
            maxBuffer: SCREENSHOT_MAX_BUFFER,
        });
        if (result.error !== undefined) {
            throw new Error(`adb ${args[0] ?? ''} failed: ${result.error.message}`);
        }
        if (result.status !== 0) {
            const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : '';
            throw new Error(`adb ${args.join(' ')} failed (exit ${result.status}): ${stderr.slice(-MAX_ERROR_TAIL)}`);
        }
        if (!Buffer.isBuffer(result.stdout)) {
            return Buffer.alloc(0);
        }
        return result.stdout;
    }

    shell(args: string[]): string {
        return this.withTransportRetry(() => this.adbOk(['shell', ...args]));
    }

    execOut(args: string[]): Buffer {
        return this.withTransportRetry(() => this.adbBuffer(['exec-out', ...args]));
    }

    private withTransportRetry<T>(run: () => T): T {
        let lastError = new Error('adb command failed');
        for (let attempt = 1; attempt <= ADB_TRANSPORT_ATTEMPTS; attempt += 1) {
            try {
                return run();
            } catch (error) {
                lastError = error instanceof Error ? error : new Error(errorMessage(error));
                if (attempt >= ADB_TRANSPORT_ATTEMPTS || !ADB_TRANSPORT_ERROR.test(lastError.message)) {
                    throw lastError;
                }
                try {
                    this.adb(['wait-for-device'], ADB_WAIT_DEVICE_MS);
                } catch {
                    // Still unreachable; the next attempt surfaces the
                    // transport error if the device stays offline.
                }
            }
        }
        throw lastError;
    }

    getPid(): string | null {
        const result = this.adb(['shell', 'pidof', this.packageName]);
        if (result.status !== 0) {
            return null;
        }
        const pid = result.stdout.trim().split(/\s+/)[0];
        return pid === undefined || pid === '' ? null : pid;
    }

    clearAppData(): void {
        const output = this.adbOk(['shell', 'pm', 'clear', this.packageName]);
        if (!output.includes('Success')) {
            throw new Error(`pm clear ${this.packageName} did not report success: ${output.trim()}`);
        }
    }

    clearLogcat(): void {
        this.adb(['logcat', '-c']);
    }

    wakeAndUnlock(): void {
        this.adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
        this.adb(['shell', 'wm', 'dismiss-keyguard']);
        this.adb(['shell', 'svc', 'power', 'stayon', 'true']);
    }

    launch(component: string, extras: string[] = []): string {
        const output = this.adbOk(['shell', 'am', 'start', '-W', '-S', '-n', component, ...extras], 60_000);
        if (/(Error type|Exception|does not exist)/i.test(output) && !output.includes('Status: ok')) {
            throw new Error(`Launching ${component} failed: ${output.trim().slice(-MAX_ERROR_TAIL)}`);
        }
        return output;
    }

    private input(args: string[], timeoutMs = ADB_TIMEOUT_MS): void {
        const command = args.join(' ');
        if (this.mode === 'tv') {
            if (args[0] !== 'keyevent' || !TV_REMOTE_KEYS.has(args[1] ?? '')) {
                throw new Error(
                    `TV Remote-only mode rejected input command "${command}"; only D-pad/Center/Back keyevents are allowed`
                );
            }
        }
        this.inputCommands.push(command);
        this.shell(['input', ...args], timeoutMs);
    }

    tapAt(x: number, y: number): void {
        this.input(['tap', String(x), String(y)]);
    }

    tapNode(node: UiNode, xFraction = 0.5, yFraction = 0.5): void {
        if (this.mode === 'tv') {
            throw new Error('TV Remote-only mode rejected a touch tap on a UI node');
        }
        const x = Math.round(node.bounds.left + (node.bounds.right - node.bounds.left) * xFraction);
        const y = Math.round(node.bounds.top + (node.bounds.bottom - node.bounds.top) * yFraction);
        this.tapAt(x, y);
    }

    typeText(text: string): void {
        if (this.mode === 'tv') {
            throw new Error('TV Remote-only mode rejected injected text input');
        }
        this.input(['text', text.replace(/ /g, '%s')]);
    }

    keyevent(code: string | number): void {
        this.input(['keyevent', String(code)]);
    }

    pressTvKey(code: string | number): void {
        if (this.mode !== 'tv') {
            throw new Error('pressTvKey is only available in TV Remote-only mode');
        }
        this.keyevent(code);
    }

    pressTvKeys(codes: (string | number)[]): void {
        if (this.mode !== 'tv') {
            throw new Error('pressTvKeys is only available in TV Remote-only mode');
        }
        if (codes.length === 0) {
            return;
        }
        for (const code of codes) {
            if (!TV_REMOTE_KEYS.has(String(code))) {
                throw new Error(`TV Remote-only mode rejected keyevent ${String(code)}`);
            }
            this.inputCommands.push(`keyevent ${String(code)}`);
        }
        if (codes.length === 1) {
            this.shell(['input', 'keyevent', String(codes[0])]);
            return;
        }
        this.shell(['input', 'keyevent', ...codes.map(String)]);
    }

    sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    inputMethodShown(): boolean {
        const result = this.adb(['shell', 'dumpsys', 'input_method']);
        return result.status === 0 && /mInputShown=true/.test(result.stdout);
    }

    hideKeyboardIfShown(): void {
        const result = this.adb(['shell', 'dumpsys', 'input_method']);
        if (result.status === 0 && /mInputShown=true/.test(result.stdout)) {
            this.keyevent('KEYCODE_BACK');
        }
    }

    rawScreencap(): Buffer {
        const bytes = this.execOut(['screencap']);
        if (bytes.length === 0) {
            throw new Error('screencap returned no data');
        }
        return bytes;
    }

    async screenshot(path: string): Promise<void> {
        const bytes = this.screenshotBuffer();
        if (bytes.length === 0) {
            throw new Error('screencap returned no data');
        }
        await writeFile(path, bytes);
    }

    screenshotBuffer(): Buffer {
        const bytes = this.execOut(['screencap', '-p']);
        if (bytes.length === 0) {
            throw new Error('screencap returned no data');
        }
        return bytes;
    }

    async dumpUi(): Promise<UiSnapshot> {
        let lastError = '';
        for (let attempt = 1; attempt <= 4; attempt += 1) {
            try {
                const result = this.adb(['shell', 'uiautomator', 'dump', '/sdcard/window.xml'], 25_000);
                if (result.status === 0) {
                    const xml = this.execOut(['cat', '/sdcard/window.xml']).toString('utf8');
                    if (xml.includes('<hierarchy')) {
                        return { xml, nodes: parseUiXml(xml) };
                    }
                    lastError = `unexpected UI dump: ${xml.slice(0, 200)}`;
                } else {
                    lastError = `${result.stderr}${result.stdout}`.trim();
                }
            } catch (error) {
                lastError = errorMessage(error);
            }
            await sleep(500);
        }
        throw new Error(`uiautomator dump failed: ${lastError.slice(-MAX_ERROR_TAIL)}`);
    }

    async waitFor(
        predicate: (nodes: UiNode[], snapshot: UiSnapshot) => UiNode | null,
        {
            description,
            timeoutMs = DEFAULT_WAIT_MS,
            intervalMs = DEFAULT_POLL_MS,
            requireAlive = true,
        }: WaitOptions
    ): Promise<WaitResult> {
        const deadline = Date.now() + timeoutMs;
        let lastSnapshot: UiSnapshot | null = null;
        let lastError = '';
        while (Date.now() < deadline) {
            if (requireAlive && this.getPid() === null) {
                const crash = this.crashLogcatTail();
                throw new Error(
                    `App process ${this.packageName} is not running (crashed or exited) while waiting for ${description}.`
                    + (crash === '' ? '' : ` Crash log: ${crash}`)
                );
            }
            let snapshot: UiSnapshot;
            try {
                snapshot = await this.dumpUi();
            } catch (error) {
                lastError = errorMessage(error);
                await sleep(intervalMs);
                continue;
            }
            lastSnapshot = snapshot;
            const found = predicate(snapshot.nodes, snapshot);
            if (found !== null) {
                return { node: found, snapshot };
            }
            await sleep(intervalMs);
        }
        const visible = lastSnapshot === null
            ? `no UI snapshot (${lastError})`
            : summarizeUi(lastSnapshot.nodes, this.packageName);
        throw new Error(`Timed out after ${timeoutMs}ms waiting for ${description}. Visible UI: ${visible}`);
    }

    captureLogcat(): string {
        const pid = this.getPid();
        if (pid !== null) {
            const result = this.adb(
                ['logcat', '-d', '-v', 'threadtime', `--pid=${pid}`],
                25_000
            );
            return `${result.stdout}${result.stderr}`.slice(-MAX_LOGCAT_CHARS);
        }
        const result = this.adb(['logcat', '-d', '-b', 'crash', '-v', 'threadtime'], 25_000);
        return `${result.stdout}${result.stderr}`.slice(-MAX_LOGCAT_CHARS);
    }

    private crashLogcatTail(): string {
        const result = this.adb(['logcat', '-d', '-b', 'crash', '-v', 'threadtime'], 10_000);
        if (result.status !== 0) {
            return '';
        }
        const text = result.stdout.trim();
        return text.length > 1200 ? text.slice(-1200) : text;
    }
}
