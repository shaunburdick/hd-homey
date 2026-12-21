import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import http, { createServer } from 'node:http';
import type { Server } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { hashPassword } from 'better-auth/crypto';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ANDROID_DIR = resolvePath(SCRIPT_DIR, '../..');
const REPO_ROOT = resolvePath(ANDROID_DIR, '../..');
const WEB_DIR = join(REPO_ROOT, 'apps/web');
const NEXT_CLI = join(REPO_ROOT, 'node_modules/next/dist/bin/next');
const FIXTURE_PATH = join(ANDROID_DIR, 'scripts/fixtures/tiny-video.webm.b64');
const LOCAL_PROPERTIES_PATH = join(ANDROID_DIR, 'local.properties');
const WEB_AGENTS_PATH = join(WEB_DIR, 'AGENTS.md');
const WEB_VERSION_PATH = join(WEB_DIR, 'version.json');
const WEB_ENSURE_VERSION_SCRIPT = join(WEB_DIR, 'scripts/ensure-version.mjs');

const TUNER_PORT = 5004;
const FAKE_TUNER_HOST = '127.0.0.1';
const EMULATOR_HOST = '10.0.2.2';
const DEMO_USERNAME = 'androidharness';
const DEMO_PASSWORD = 'android-harness-password';
const MAX_LOG_CHARS = 8_000;
const STARTUP_TIMEOUT_MS = 60_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;
const HEALTH_TIMEOUT_MS = 5_000;
const RETRY_MS = 500;
const HTTP_OK = 200;
const AUTH_SECRET_BYTES = 32;
const REAL_TUNER_PROBE_TIMEOUT_MS = 6_000;
const REAL_TUNER_PROBE_LIMIT = 12;
const REAL_LINEUP_SHOWCASE_COUNT = 3;

export type BackendMode = 'local-fake-tuner' | 'local-real-tuner' | 'external-server';
export type BackendFixture = 'default' | 'empty-lineup' | 'failing-stream';

export interface ChannelFixture {
    id: number;
    guideNumber: string;
    guideName: string;
    url: string;
}

export interface BackendContext {
    mode: BackendMode;
    hostUrl: string;
    appUrl: string;
    username: string;
    password: string;
    channels: ChannelFixture[];
    tunerRequests: string[];
    fakeTuner: boolean;
    preferredChannel: string | null;
    transcodingEnabled: boolean;
    pause: () => void;
    resume: () => void;
    expireDeviceCode: (code: string) => void;
    logs: () => string;
    stop: () => Promise<void>;
}

export interface ChannelPreference {
    channelId: number;
    tunerId: number;
    guideNumber: string;
    guideName: string;
    isFavorite: boolean;
    isHidden: boolean;
}

interface ChannelSeed {
    guideNumber: string;
    guideName: string;
    videoCodec: string;
    audioCodec: string;
    hd: number;
    url: string;
}

interface FakeTuner {
    server: Server;
    requests: string[];
    stop: () => Promise<void>;
}

interface AppProcess {
    child: ChildProcessWithoutNullStreams;
    logs: string;
}

function delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function sanitizeError(error: unknown, secrets: string[]): string {
    let message = errorMessage(error);
    for (const secret of secrets) {
        if (secret !== '') {
            message = message.split(secret).join('<redacted>');
        }
    }
    return message;
}

function sanitizeServerLogs(logs: string, secrets: string[]): string {
    let safe = logs;
    for (const secret of secrets) {
        if (secret !== '') {
            safe = safe.split(secret).join('<real-tuner>');
        }
    }
    return safe.replace(/([?&]token=)[^&\s"]+/gi, '$1<redacted>');
}

async function reservePort(): Promise<number> {
    const server = createServer();
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            server.off('error', reject);
            resolve();
        });
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
        throw new Error('Failed to reserve a free port');
    }
    await new Promise<void>((resolve, reject) => {
        server.close((error) => {
            if (error !== null && error !== undefined) {
                reject(error);
            } else {
                resolve();
            }
        });
    });
    return address.port;
}

function loadTinyVideo(): Buffer {
    const encoded = readFileSync(FIXTURE_PATH, 'utf8').replace(/\s+/g, '');
    return Buffer.from(encoded, 'base64');
}

async function startFakeTuner(
    payload: Buffer,
    guideNumbers: string[],
    failStreams = false
): Promise<FakeTuner> {
    const requests: string[] = [];
    const server = createServer((request, response) => {
        const path = (request.url ?? '/').split('?')[0];
        requests.push(path);
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.writeHead(405);
            response.end();
            return;
        }
        if (path === '/lineup.json') {
            response.writeHead(HTTP_OK, { 'Content-Type': 'application/json' });
            response.end('[]');
            return;
        }
        const match = /^\/auto\/v(.+)$/.exec(path);
        if (match === null || !guideNumbers.includes(match[1])) {
            response.writeHead(404);
            response.end();
            return;
        }
        if (failStreams) {
            response.writeHead(500, { 'Content-Type': 'text/plain' });
            response.end('Harness failing stream');
            return;
        }
        response.writeHead(HTTP_OK, {
            'Content-Type': 'video/webm',
            'Content-Length': String(payload.length),
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
        });
        if (request.method === 'HEAD') {
            response.end();
            return;
        }
        response.end(payload);
    });

    try {
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(TUNER_PORT, FAKE_TUNER_HOST, () => {
                server.off('error', reject);
                resolve();
            });
        });
    } catch (error) {
        throw new Error(
            `Fake tuner could not listen on ${FAKE_TUNER_HOST}:${TUNER_PORT}: ${errorMessage(error)}. `
            + 'Stop the process using that port or pass --server-url for an existing HD Homey server.'
        );
    }

    return {
        server,
        requests,
        stop: async () => {
            if (!server.listening) {
                return;
            }
            server.closeAllConnections();
            await new Promise<void>((resolve, reject) => {
                server.close((error) => {
                    if (error !== null && error !== undefined) {
                        reject(error);
                    } else {
                        resolve();
                    }
                });
            });
        },
    };
}

function makeAppEnvironment({
    authSecret,
    dbPath,
    baseUrl,
    transcodeDir,
}: {
    authSecret: string;
    dbPath: string;
    baseUrl: string;
    transcodeDir: string;
}): NodeJS.ProcessEnv {
    return {
        ...process.env,
        AUTH_SECRET: authSecret,
        AUTH_SECURE_COOKIES: 'false',
        BETTER_AUTH_URL: baseUrl,
        HD_HOMEY_BASE_PATH: '',
        HD_HOMEY_DB_PATH: dbPath,
        HD_HOMEY_PROXY_HOST: '',
        HD_HOMEY_TRANSCODE_DIR: transcodeDir,
        NEXT_TELEMETRY_DISABLED: '1',
        NODE_ENV: 'development',
    };
}

function runMigrations(env: NodeJS.ProcessEnv): void {
    const result = spawnSync('npm', ['run', 'db:migrate'], {
        cwd: WEB_DIR,
        env,
        encoding: 'utf8',
        stdio: 'pipe',
    });
    if (result.status !== 0) {
        const output = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
        throw new Error(`Temporary SQLite migrations failed: ${output.slice(-600)}`);
    }
}

function startNext({ env, port }: { env: NodeJS.ProcessEnv; port: number }): AppProcess {
    const child = spawn(
        process.execPath,
        [NEXT_CLI, 'dev', '--hostname', '127.0.0.1', '--port', String(port)],
        { cwd: WEB_DIR, env, stdio: 'pipe' }
    );
    const app: AppProcess = { child, logs: '' };
    const append = (chunk: Buffer): void => {
        app.logs = `${app.logs}${chunk.toString()}`.slice(-MAX_LOG_CHARS);
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    return app;
}

async function stopNext(app: AppProcess | null): Promise<void> {
    if (app === null || app.child.exitCode !== null) {
        return;
    }
    app.child.kill('SIGTERM');
    let timeout: NodeJS.Timeout | null = null;
    await Promise.race([
        new Promise<void>((resolve) => app.child.once('exit', () => resolve())),
        new Promise<void>((resolve) => {
            timeout = setTimeout(() => {
                app.child.kill('SIGKILL');
                resolve();
            }, SHUTDOWN_TIMEOUT_MS);
        }),
    ]);
    if (timeout !== null) {
        clearTimeout(timeout);
    }
}

async function fetchHealth(baseUrl: string): Promise<boolean> {
    try {
        const response = await fetch(`${baseUrl}/api/health`, {
            signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
        });
        await response.body?.cancel();
        return response.status === HTTP_OK;
    } catch {
        return false;
    }
}

async function waitForHealth({
    baseUrl,
    timeoutMs,
    app,
}: {
    baseUrl: string;
    timeoutMs: number;
    app?: AppProcess;
}): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (app !== undefined && app.child.exitCode !== null) {
            throw new Error(`Next.js exited during startup: ${app.logs.slice(-1200)}`);
        }
        if (await fetchHealth(baseUrl)) {
            return;
        }
        await delay(RETRY_MS);
    }
    const suffix = app === undefined ? '' : `: ${app.logs.slice(-1200)}`;
    throw new Error(`HD Homey server did not become reachable at ${baseUrl}/api/health within ${timeoutMs}ms${suffix}`);
}

function fakeChannelSeeds(): ChannelSeed[] {
    return [
        { guideNumber: '2.1', guideName: 'Harness One', videoCodec: 'VP8', audioCodec: 'OPUS', hd: 1 },
        { guideNumber: '4.1', guideName: 'Harness Two', videoCodec: 'VP8', audioCodec: 'OPUS', hd: 1 },
        { guideNumber: '7.1', guideName: 'Harness Three', videoCodec: 'VP8', audioCodec: 'OPUS', hd: 0 },
    ].map((channel) => ({
        ...channel,
        url: `http://${FAKE_TUNER_HOST}:${TUNER_PORT}/auto/v${channel.guideNumber}`,
    }));
}

interface RealTunerLineupEntry {
    GuideNumber: string;
    GuideName: string;
    URL: string;
    VideoCodec: string;
    AudioCodec: string;
    HD: number;
}

function parseRealTunerLineup(value: unknown): RealTunerLineupEntry[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const entries: RealTunerLineupEntry[] = [];
    for (const item of value) {
        if (typeof item !== 'object' || item === null) {
            continue;
        }
        const record = item as Record<string, unknown>;
        const guideNumber = typeof record.GuideNumber === 'string' ? record.GuideNumber.trim() : '';
        const guideName = typeof record.GuideName === 'string' ? record.GuideName.trim() : '';
        if (guideNumber === '' || guideName === '') {
            continue;
        }
        entries.push({
            GuideNumber: guideNumber,
            GuideName: guideName,
            URL: typeof record.URL === 'string' ? record.URL : '',
            VideoCodec: typeof record.VideoCodec === 'string' ? record.VideoCodec : 'MPEG2',
            AudioCodec: typeof record.AudioCodec === 'string' ? record.AudioCodec : 'AC3',
            HD: record.HD === true || record.HD === 1 ? 1 : 0,
        });
    }
    return entries.sort((left, right) => (
        (Number.parseFloat(left.GuideNumber) || 0) - (Number.parseFloat(right.GuideNumber) || 0)
    ));
}

export function readLocalProperties(): Record<string, string> {
    if (!existsSync(LOCAL_PROPERTIES_PATH)) {
        return {};
    }
    const values: Record<string, string> = {};
    const lines = readFileSync(LOCAL_PROPERTIES_PATH, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('!')) {
            continue;
        }
        const separator = trimmed.indexOf('=');
        if (separator === -1) {
            continue;
        }
        values[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim();
    }
    return values;
}

export function readRealTunerAddress(): string {
    const address = readLocalProperties()['harness.tuner.address'] ?? '';
    if (address === '') {
        throw new Error(
            'Real tuner mode requires harness.tuner.address in untracked apps/android/local.properties'
        );
    }
    return address;
}

async function fetchRealTunerLineup(address: string): Promise<ChannelSeed[]> {
    let requestUrl: URL;
    try {
        requestUrl = new URL(address);
        requestUrl.pathname = '/lineup.json';
    } catch {
        throw new Error('harness.tuner.address in local.properties is not a valid URL');
    }
    const secrets = [address, requestUrl.href, requestUrl.host, requestUrl.hostname];
    let response: Response;
    try {
        response = await fetch(requestUrl, { signal: AbortSignal.timeout(8_000) });
    } catch (error) {
        throw new Error(`Could not fetch real tuner lineup: ${sanitizeError(error, secrets)}`);
    }
    if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Real tuner lineup request failed with HTTP ${response.status}`);
    }
    let body: unknown;
    try {
        body = await response.json();
    } catch (error) {
        throw new Error(`Real tuner lineup was not valid JSON: ${sanitizeError(error, secrets)}`);
    }
    const entries = parseRealTunerLineup(body);
    if (entries.length === 0) {
        throw new Error('Real tuner lineup did not contain any usable channels');
    }
    return entries.map((entry) => ({
        guideNumber: entry.GuideNumber,
        guideName: entry.GuideName,
        videoCodec: entry.VideoCodec,
        audioCodec: entry.AudioCodec,
        hd: entry.HD,
        url: entry.URL,
    }));
}

function probeStream(url: URL, timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
        let settled = false;
        let timer: NodeJS.Timeout | null = null;
        let request: http.ClientRequest | null = null;
        const finish = (result: boolean): void => {
            if (settled) {
                return;
            }
            settled = true;
            if (timer !== null) {
                clearTimeout(timer);
            }
            request?.destroy();
            resolve(result);
        };
        request = http.get(url, (response) => {
            if (response.statusCode !== HTTP_OK) {
                response.resume();
                finish(false);
                return;
            }
            response.once('data', () => finish(true));
            response.on('error', () => finish(false));
        });
        timer = setTimeout(() => finish(false), timeoutMs);
        request.on('error', () => finish(false));
    });
}

async function findPlayableRealChannel(
    address: string,
    channels: ChannelSeed[]
): Promise<ChannelSeed | null> {
    let baseUrl: URL;
    try {
        baseUrl = new URL(address);
    } catch {
        return null;
    }
    baseUrl.port = String(TUNER_PORT);
    for (const channel of channels.slice(0, REAL_TUNER_PROBE_LIMIT)) {
        const probeUrl = new URL(baseUrl);
        probeUrl.pathname = `/auto/v${channel.guideNumber}`;
        if (await probeStream(probeUrl, REAL_TUNER_PROBE_TIMEOUT_MS)) {
            return channel;
        }
    }
    return null;
}

function isFFmpegAvailable(): boolean {
    const result = spawnSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-version'], {
        encoding: 'utf8',
        timeout: 5_000,
    });
    return result.status === 0;
}

async function seedDatabase({
    dbPath,
    username,
    password,
    tunerName,
    tunerAddress,
    channels,
    transcodingEnabled,
}: {
    dbPath: string;
    username: string;
    password: string;
    tunerName: string;
    tunerAddress: string;
    channels: ChannelSeed[];
    transcodingEnabled: boolean;
}): Promise<ChannelFixture[]> {
    const passwordHash = await hashPassword(password);
    const userId = randomUUID();
    const db = new Database(dbPath);
    try {
        db.prepare(`
            INSERT INTO user (
                id, name, email, email_verified, username, display_username, role, is_active
            ) VALUES (?, ?, ?, 0, ?, ?, 'admin', 1)
        `).run(
            userId,
            'Android Harness User',
            `${username}@local.hdhomey.app`,
            username,
            username,
        );
        db.prepare(`
            INSERT INTO account (
                id, account_id, provider_id, user_id, password, updated_at
            ) VALUES (?, ?, 'credential', ?, ?, ?)
        `).run(randomUUID(), userId, userId, passwordHash, Date.now());
        const tunerResult = db.prepare(`
            INSERT INTO tuners (name, path, is_active)
            VALUES (?, ?, 1)
        `).run(tunerName, tunerAddress);
        const tunerId = Number(tunerResult.lastInsertRowid);
        const insertChannel = db.prepare(`
            INSERT INTO channels (
                fk_tuner, guideNumber, guideName, videoCodec, audioCodec, hd, url, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        `);
        const fixtures: ChannelFixture[] = [];
        for (const channel of channels) {
            const result = insertChannel.run(
                tunerId,
                channel.guideNumber,
                channel.guideName,
                channel.videoCodec,
                channel.audioCodec,
                channel.hd,
                channel.url
            );
            fixtures.push({
                id: Number(result.lastInsertRowid),
                guideNumber: channel.guideNumber,
                guideName: channel.guideName,
                url: channel.url,
            });
        }
        if (transcodingEnabled) {
            const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
            const settings: [string, string][] = [
                ['transcoding.enabled', 'true'],
                ['transcoding.preset', 'low'],
                ['transcoding.video_codec', 'libx264'],
                ['transcoding.video_bitrate', '1000'],
                ['transcoding.audio_bitrate', '96'],
                ['transcoding.resolution', '480p'],
                ['transcoding.framerate', '30'],
                ['transcoding.segment_duration', '2'],
                ['transcoding.playlist_size', '20'],
            ];
            for (const [key, value] of settings) {
                insertSetting.run(key, value);
            }
        }
        return fixtures;
    } finally {
        db.close();
    }
}

export function hostUrlFor(appUrl: string): string {
    const parsed = new URL(appUrl);
    if (parsed.hostname === EMULATOR_HOST) {
        parsed.hostname = '127.0.0.1';
    }
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${path}`;
}

export async function connectExternalBackend({
    appUrl,
    username,
    password,
}: {
    appUrl: string;
    username: string;
    password: string;
}): Promise<BackendContext> {
    const normalizedAppUrl = appUrl.replace(/\/+$/, '');
    let hostUrl: string;
    try {
        hostUrl = hostUrlFor(normalizedAppUrl);
    } catch {
        throw new Error(`--server-url is not a valid URL: ${appUrl}`);
    }
    await waitForHealth({ baseUrl: hostUrl, timeoutMs: 10_000 });
    return {
        mode: 'external-server',
        hostUrl,
        appUrl: normalizedAppUrl,
        username,
        password,
        channels: [],
        tunerRequests: [],
        fakeTuner: false,
        preferredChannel: null,
        transcodingEnabled: false,
        pause: () => undefined,
        resume: () => undefined,
        expireDeviceCode: () => undefined,
        logs: () => '',
        stop: async () => undefined,
    };
}

function descendantPids(rootPid: number): number[] {
    const result = spawnSync('ps', ['-eo', 'pid=,ppid='], { encoding: 'utf8', timeout: 5_000 });
    if (result.status !== 0) {
        return [rootPid];
    }
    const children = new Map<number, number[]>();
    for (const line of (result.stdout ?? '').split(/\r?\n/)) {
        const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
        if (match === null) {
            continue;
        }
        const pid = Number(match[1]);
        const ppid = Number(match[2]);
        const existing = children.get(ppid) ?? [];
        existing.push(pid);
        children.set(ppid, existing);
    }
    const ordered: number[] = [];
    const queue = [rootPid];
    while (queue.length > 0) {
        const pid = queue.shift();
        if (pid === undefined) {
            break;
        }
        ordered.push(pid);
        queue.push(...(children.get(pid) ?? []));
    }
    return ordered;
}

export async function startLocalBackend({
    realTunerAddress,
    fixture = 'default',
}: {
    realTunerAddress?: string;
    fixture?: BackendFixture;
} = {}): Promise<BackendContext> {
    const tempDirectory = await mkdtemp(join(tmpdir(), 'hd-homey-android-harness-'));
    const dbPath = join(tempDirectory, 'db', 'hd-homey.sqlite');
    const transcodeDir = join(tempDirectory, 'transcoding');
    let fakeTuner: FakeTuner | null = null;
    let app: AppProcess | null = null;
    const webAgentsExisted = existsSync(WEB_AGENTS_PATH);
    const webVersionExisted = existsSync(WEB_VERSION_PATH);

    const ensureWebVersionFile = (): void => {
        if (webVersionExisted) {
            return;
        }
        const result = spawnSync(process.execPath, [WEB_ENSURE_VERSION_SCRIPT], {
            cwd: WEB_DIR,
            env: process.env,
            encoding: 'utf8',
            timeout: 15_000,
        });
        if (result.status !== 0) {
            throw new Error(
                `Generating web version.json failed: ${(result.stderr ?? result.stdout ?? '').slice(-600)}`
            );
        }
    };

    const cleanupNextAgentFile = async (): Promise<void> => {
        if (!webAgentsExisted) {
            await rm(WEB_AGENTS_PATH, { force: true });
        }
        if (!webVersionExisted) {
            await rm(WEB_VERSION_PATH, { force: true });
        }
    };

    try {
        let channels: ChannelSeed[];
        let tunerAddress: string;
        let mode: BackendMode;
        let preferredChannel: string | null = null;
        let transcodingEnabled = false;
        if (realTunerAddress !== undefined) {
            const lineup = await fetchRealTunerLineup(realTunerAddress);
            const showcase = lineup.slice(0, REAL_LINEUP_SHOWCASE_COUNT);
            const playable = await findPlayableRealChannel(realTunerAddress, lineup);
            if (playable === null) {
                channels = showcase;
            } else {
                preferredChannel = playable.guideName;
                channels = showcase.some((entry) => entry.guideNumber === playable.guideNumber)
                    ? showcase
                    : [...showcase, playable];
            }
            tunerAddress = realTunerAddress;
            mode = 'local-real-tuner';
            transcodingEnabled = isFFmpegAvailable();
        } else {
            if (fixture === 'empty-lineup') {
                channels = [];
            } else {
                channels = fakeChannelSeeds();
            }
            tunerAddress = `http://${FAKE_TUNER_HOST}:${TUNER_PORT}`;
            fakeTuner = await startFakeTuner(
                loadTinyVideo(),
                channels.map((channel) => channel.guideNumber),
                fixture === 'failing-stream'
            );
            mode = 'local-fake-tuner';
        }

        const port = await reservePort();
        const hostUrl = `http://127.0.0.1:${port}`;
        const appUrl = `http://${EMULATOR_HOST}:${port}`;
        const env = makeAppEnvironment({
            authSecret: randomBytes(AUTH_SECRET_BYTES).toString('base64url'),
            dbPath,
            baseUrl: hostUrl,
            transcodeDir,
        });
        runMigrations(env);
        ensureWebVersionFile();
        const channelFixtures = await seedDatabase({
            dbPath,
            username: DEMO_USERNAME,
            password: DEMO_PASSWORD,
            tunerName: mode === 'local-real-tuner' ? 'Local Tuner' : 'Harness Tuner',
            tunerAddress,
            channels,
            transcodingEnabled,
        });
        app = startNext({ env, port });
        await waitForHealth({ baseUrl: hostUrl, timeoutMs: STARTUP_TIMEOUT_MS, app });

        const fake = fakeTuner;
        const logSecrets = realTunerAddress === undefined
            ? []
            : [realTunerAddress, new URL(realTunerAddress).host, new URL(realTunerAddress).hostname];
        let pausedPids: number[] = [];
        const pause = (): void => {
            const rootPid = app?.child.pid;
            if (rootPid === undefined || pausedPids.length > 0) {
                return;
            }
            pausedPids = descendantPids(rootPid);
            for (const pid of pausedPids) {
                try {
                    process.kill(pid, 'SIGSTOP');
                } catch {
                    // Process may have exited between listing and signalling.
                }
            }
        };
        const resume = (): void => {
            if (pausedPids.length === 0) {
                return;
            }
            const pids = pausedPids;
            pausedPids = [];
            for (const pid of pids) {
                try {
                    process.kill(pid, 'SIGCONT');
                } catch {
                    // Process may have exited while paused.
                }
            }
        };
        return {
            mode,
            hostUrl,
            appUrl,
            username: DEMO_USERNAME,
            password: DEMO_PASSWORD,
            channels: channelFixtures,
            tunerRequests: fake === null ? [] : fake.requests,
            fakeTuner: fake !== null,
            preferredChannel,
            transcodingEnabled,
            pause,
            resume,
            expireDeviceCode: (code: string) => {
                const db = new Database(dbPath);
                try {
                    db.prepare('UPDATE device_codes SET expires_at = ? WHERE code = ?')
                        .run(Date.now() - 1000, code.toUpperCase());
                } finally {
                    db.close();
                }
            },
            logs: () => sanitizeServerLogs(app?.logs ?? '', logSecrets),
            stop: async () => {
                resume();
                await stopNext(app);
                app = null;
                await cleanupNextAgentFile();
                if (fake !== null) {
                    await fake.stop().catch(() => undefined);
                }
                await rm(tempDirectory, { recursive: true, force: true });
            },
        };
    } catch (error) {
        await stopNext(app);
        await cleanupNextAgentFile();
        if (fakeTuner !== null) {
            await fakeTuner.stop().catch(() => undefined);
        }
        await rm(tempDirectory, { recursive: true, force: true });
        throw error;
    }
}

function cookieHeader(response: Response): string {
    return response.headers.getSetCookie()
        .map((cookie) => {
            const delimiter = cookie.indexOf(';');
            return delimiter === -1 ? cookie : cookie.slice(0, delimiter);
        })
        .join('; ');
}

function originHeaderFor(hostUrl: string): string {
    return new URL(hostUrl).origin;
}

export async function signIn({
    hostUrl,
    username,
    password,
}: {
    hostUrl: string;
    username: string;
    password: string;
}): Promise<string> {
    const response = await fetch(`${hostUrl}/api/auth/sign-in/username`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            origin: originHeaderFor(hostUrl),
        },
        body: JSON.stringify({ username, password }),
        signal: AbortSignal.timeout(10_000),
    });
    const body = await response.text();
    if (response.status !== HTTP_OK) {
        throw new Error(`Web sign-in failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
    }
    const cookie = cookieHeader(response);
    if (cookie === '') {
        throw new Error('Web sign-in response did not set a session cookie');
    }
    return cookie;
}

export async function authorizeDevice({
    hostUrl,
    cookie,
    code,
}: {
    hostUrl: string;
    cookie: string;
    code: string;
}): Promise<void> {
    const response = await fetch(`${hostUrl}/api/auth/device/authorize`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            origin: originHeaderFor(hostUrl),
            cookie,
        },
        body: JSON.stringify({ code }),
        signal: AbortSignal.timeout(10_000),
    });
    const body = await response.text();
    if (response.status !== HTTP_OK) {
        throw new Error(`Device authorization failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(body);
    } catch {
        throw new Error('Device authorization response was not valid JSON');
    }
    if (typeof parsed !== 'object' || parsed === null || (parsed as { success?: unknown }).success !== true) {
        throw new Error('Device authorization response did not report success');
    }
}

function isChannelPreference(value: unknown): value is ChannelPreference {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const record = value as Record<string, unknown>;
    return typeof record.channelId === 'number'
        && typeof record.tunerId === 'number'
        && typeof record.guideNumber === 'string'
        && typeof record.guideName === 'string'
        && typeof record.isFavorite === 'boolean'
        && typeof record.isHidden === 'boolean';
}

export async function fetchChannelPreferences({
    hostUrl,
    cookie,
}: {
    hostUrl: string;
    cookie: string;
}): Promise<ChannelPreference[]> {
    const response = await fetch(`${hostUrl}/api/preferences/channels`, {
        headers: { cookie },
        signal: AbortSignal.timeout(10_000),
    });
    const body = await response.text();
    if (response.status !== HTTP_OK) {
        throw new Error(`Fetching channel preferences failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(body);
    } catch {
        throw new Error('Channel preferences response was not valid JSON');
    }
    if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Channel preferences response had an unexpected shape');
    }
    const data = (parsed as { data?: unknown }).data;
    if (!Array.isArray(data)) {
        throw new Error('Channel preferences response did not include a data array');
    }
    return data.filter(isChannelPreference);
}
