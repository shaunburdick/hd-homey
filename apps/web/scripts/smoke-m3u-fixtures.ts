import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { generateHashPassword } from '../src/lib/user';
import {
    createFakeTuner,
    createTransportPayload,
    seedDatabase,
    setOwnerActive as setOwnerActiveInDatabase,
    smokeConfig,
} from './smoke-m3u-data';
import type { FakeTuner } from './smoke-m3u-data';

const WEB_DIR = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = resolvePath(WEB_DIR, '../..');
const NEXT_CLI = join(REPO_ROOT, 'node_modules/next/dist/bin/next');
const AUTH_SECRET_BYTES = 32;
const WAIT_RETRY_MS = 250;
const STARTUP_TIMEOUT_MS = 60000;
const SHUTDOWN_TIMEOUT_MS = 10000;
const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const APP_LOG_LIMIT = 8000;
const STARTUP_LOG_LENGTH = 1200;
const HTTP_SERVER_ERROR = 500;

export { smokeConfig } from './smoke-m3u-data';

interface AppProcess {
    child: ChildProcessWithoutNullStreams;
    logs: string;
}

export interface SmokeContext {
    tempDirectory: string;
    dbPath: string;
    port: number;
    origin: string;
    userId: string;
    fakeTuner: FakeTuner;
    payload: Buffer;
    app: AppProcess | null;
    sessionCookie: string;
    playlistKey: string;
    playlistBody: string;
    playlistEntries: string[];
    directToken: string;
    directTokenExpiry: number;
    openStreamReader: ReadableStreamDefaultReader<Uint8Array> | null;
    openStreamInitialChunk: Buffer | null;
    replacementKey: string;
}

interface AppEnvironmentOptions {
    authSecret: string;
    dbPath: string;
    origin: string;
    port: number;
}

interface RequestOptions {
    context: SmokeContext;
    path: string;
    cookie?: string;
    init?: RequestInit;
}

interface EntryRequestOptions {
    context: SmokeContext;
    entry: string;
    init?: RequestInit;
}

export interface StreamTokenResponse {
    token: string;
    expiresAt: number;
    tunerId: number;
    channelId: number;
}

let checkFailureReported = false;

export async function check({
    name,
    run,
}: {
    name: string;
    run: () => Promise<void>;
}): Promise<void> {
    try {
        await run();
        process.stdout.write(`PASS: ${name}\n`);
    } catch (error) {
        checkFailureReported = true;
        const message = error instanceof Error ? error.message : 'Unknown failure';
        process.stderr.write(`FAIL: ${name} — ${message}\n`);
        throw error;
    }
}

export function hasCheckFailure(): boolean {
    return checkFailureReported;
}

async function listen(server: Server, port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
            server.off('error', reject);
            resolve();
        });
    });
}

async function reservePort(): Promise<number> {
    const server = createServer();
    await listen(server, 0);
    const address = server.address();
    assert.ok(address !== null && typeof address !== 'string', 'Free-port reservation failed');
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

function makeAppEnvironment({
    authSecret,
    dbPath,
    origin,
    port,
}: AppEnvironmentOptions): NodeJS.ProcessEnv {
    return {
        ...process.env,
        AUTH_SECRET: authSecret,
        AUTH_SECURE_COOKIES: 'false',
        BETTER_AUTH_URL: origin,
        HD_HOMEY_BASE_PATH: smokeConfig.basePath,
        HD_HOMEY_DB_PATH: dbPath,
        HD_HOMEY_PROXY_HOST: smokeConfig.proxyHost,
        HD_HOMEY_STREAM_TOKEN_EXPIRY: String(smokeConfig.tokenExpirySeconds),
        NEXT_TELEMETRY_DISABLED: '1',
        NODE_ENV: 'development',
        PORT: String(port),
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
        throw new Error('Temporary SQLite migrations failed');
    }
}

function startNext({ env, port }: { env: NodeJS.ProcessEnv; port: number }): AppProcess {
    const child = spawn(
        process.execPath,
        [NEXT_CLI, 'dev', '--hostname', '127.0.0.1', '--port', String(port)],
        { cwd: WEB_DIR, env, stdio: 'pipe' },
    );
    const app: AppProcess = { child, logs: '' };
    const append = (chunk: Buffer): void => {
        app.logs = `${app.logs}${chunk.toString()}`.slice(-APP_LOG_LIMIT);
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    return app;
}

function delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForNext({ app, origin }: { app: AppProcess; origin: string }): Promise<void> {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (app.child.exitCode !== null) {
            throw new Error(`Next.js exited during startup: ${app.logs.slice(-STARTUP_LOG_LENGTH)}`);
        }
        try {
            const response = await fetch(`${origin}/users/signin`);
            if (response.status < HTTP_SERVER_ERROR) {
                return;
            }
            await response.body?.cancel();
        } catch {
            await delay(WAIT_RETRY_MS);
        }
        await delay(WAIT_RETRY_MS);
    }
    throw new Error(`Next.js did not become ready: ${app.logs.slice(-STARTUP_LOG_LENGTH)}`);
}

async function stopNext(app: AppProcess | null): Promise<void> {
    if (app === null) {
        return;
    }
    if (app.child.exitCode !== null) {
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

async function prepareDatabase(context: SmokeContext, env: NodeJS.ProcessEnv): Promise<void> {
    await check({
        name: 'Temporary database migrations and seeded records',
        run: async () => {
            runMigrations(env);
            const passwordHash = await generateHashPassword(smokeConfig.password);
            await seedDatabase({
                dbPath: context.dbPath,
                passwordHash,
                userId: context.userId,
            });
        },
    });
}

export async function cleanupSmoke(context: SmokeContext): Promise<void> {
    await context.openStreamReader?.cancel().catch(() => null);
    await stopNext(context.app);
    await context.fakeTuner.stop().catch(() => null);
    await rm(context.tempDirectory, { recursive: true, force: true });
}

export async function setupSmoke(): Promise<SmokeContext> {
    const tempDirectory = await mkdtemp(join(tmpdir(), 'hd-homey-m3u-smoke-'));
    const port = await reservePort();
    const payload = createTransportPayload();
    const context: SmokeContext = {
        tempDirectory,
        dbPath: join(tempDirectory, 'db', 'hd-homey.sqlite'),
        port,
        origin: `http://127.0.0.1:${port}`,
        userId: randomUUID(),
        fakeTuner: createFakeTuner(payload),
        payload,
        app: null,
        sessionCookie: '',
        playlistKey: '',
        playlistBody: '',
        playlistEntries: [],
        directToken: '',
        directTokenExpiry: 0,
        openStreamReader: null,
        openStreamInitialChunk: null,
        replacementKey: '',
    };
    try {
        await listen(context.fakeTuner.server, smokeConfig.tunerPort);
        const env = makeAppEnvironment({
            authSecret: randomBytes(AUTH_SECRET_BYTES).toString('base64url'),
            dbPath: context.dbPath,
            origin: context.origin,
            port,
        });
        await prepareDatabase(context, env);
        context.app = startNext({ env, port });
        await waitForNext({ app: context.app, origin: context.origin });
        return context;
    } catch (error) {
        await cleanupSmoke(context);
        throw error;
    }
}

export async function restartWithNewSecret(context: SmokeContext): Promise<void> {
    await stopNext(context.app);
    context.app = null;
    const env = makeAppEnvironment({
        authSecret: randomBytes(AUTH_SECRET_BYTES).toString('base64url'),
        dbPath: context.dbPath,
        origin: context.origin,
        port: context.port,
    });
    context.app = startNext({ env, port: context.port });
    await waitForNext({ app: context.app, origin: context.origin });
}

export function setOwnerActive(context: SmokeContext, isActive: boolean): void {
    setOwnerActiveInDatabase({
        dbPath: context.dbPath,
        userId: context.userId,
        isActive,
    });
}

function publicUrl(context: SmokeContext, path: string): URL {
    return new URL(`${smokeConfig.basePath}${path}`, context.origin);
}

function upstreamUrl(publicRequestUrl: URL, origin: string): URL {
    const url = new URL(publicRequestUrl);
    const localOrigin = new URL(origin);
    url.protocol = localOrigin.protocol;
    url.hostname = localOrigin.hostname;
    url.port = localOrigin.port;
    if (url.pathname.startsWith(smokeConfig.basePath)) {
        const pathWithoutPrefix = url.pathname.slice(smokeConfig.basePath.length);
        url.pathname = pathWithoutPrefix === '' ? '/' : pathWithoutPrefix;
    }
    return url;
}

export async function publicRequest({
    context,
    cookie,
    init,
    path,
}: RequestOptions): Promise<Response> {
    const url = upstreamUrl(publicUrl(context, path), context.origin);
    const headers = new Headers(init?.headers);
    if (cookie !== undefined && cookie !== '') {
        headers.set('cookie', cookie);
    }
    return await fetch(url, { ...init, headers });
}

export async function playlistEntryRequest({
    context,
    entry,
    init,
}: EntryRequestOptions): Promise<Response> {
    return await fetch(upstreamUrl(new URL(entry), context.origin), init);
}

export function cookieHeader(response: Response): string {
    return response.headers.getSetCookie()
        .map((cookie) => {
            const delimiter = cookie.indexOf(';');
            return delimiter === -1 ? cookie : cookie.slice(0, delimiter);
        })
        .join('; ');
}

export function extractPlaylistKey(html: string): string | null {
    return /<code>([A-Za-z0-9_-]{43})<\/code>/.exec(html)?.[1] ?? null;
}

export function playlistPath(key?: string): string {
    const query = key === undefined ? '' : `?token=${encodeURIComponent(key)}`;
    return `/api/channels/playlist.m3u${query}`;
}

export function streamPath(channelId: number, credential: string): string {
    return `/tuners/${smokeConfig.tunerIds.active}/channel/${channelId}/stream?token=${encodeURIComponent(credential)}`;
}

export function playlistEntries(body: string): string[] {
    return body.split(/\r?\n/).filter((line) => line.startsWith('http'));
}

export function guideNumbers(body: string): string[] {
    return [...body.matchAll(/^#EXTINF:-1,([^ ]+)/gm)].map((match) => match[1]);
}

export async function responseBytes(response: Response): Promise<Buffer> {
    return Buffer.from(await response.arrayBuffer());
}

export function isStreamTokenResponse(value: unknown): value is StreamTokenResponse {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const body = value as Record<string, unknown>;
    return typeof body.token === 'string'
        && typeof body.expiresAt === 'number'
        && typeof body.tunerId === 'number'
        && typeof body.channelId === 'number';
}

export function printDuration(startedAt: number): void {
    const elapsedSeconds = Math.round((performance.now() - startedAt) / MILLISECONDS_PER_SECOND);
    const minutesPart = Math.floor(elapsedSeconds / SECONDS_PER_MINUTE);
    const secondsPart = elapsedSeconds % SECONDS_PER_MINUTE;
    process.stdout.write(`Duration: ${minutesPart}:${String(secondsPart).padStart(2, '0')}\n`);
}
