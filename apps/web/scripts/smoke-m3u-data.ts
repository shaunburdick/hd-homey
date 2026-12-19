import { randomUUID } from 'node:crypto';
import type { Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import Database from 'better-sqlite3';

const TUNER_PORT = 5004;
const PACKET_SIZE = 188;
const SLOW_STREAM_DELAY_MS = 7000;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const MPEG_TS_SYNC_BYTE = 0x47;
const MPEG_TS_PID_BYTE = 0x40;
const MPEG_TS_HEADER_BYTE = 0x10;
const PACKET_HEADER_LENGTH = 4;
const PAYLOAD_MULTIPLIER = 17;
const PAYLOAD_OFFSET = 23;
const BYTE_MODULO = 256;

export const smokeConfig = {
    tunerPort: TUNER_PORT,
    basePath: '/m3u-smoke',
    proxyHost: 'https://m3u-proxy.example.test',
    tunerAddress: `http://127.0.0.1:${TUNER_PORT}`,
    username: 'm3usmoke',
    password: 'm3u-smoke-password',
    tokenExpirySeconds: 5,
    http: {
        ok: HTTP_OK,
        unauthorized: 401,
        forbidden: 403,
        notFound: HTTP_NOT_FOUND,
    },
    tunerIds: { active: 1, inactive: 2 },
    channelIds: {
        hidden: 21,
        ten: 22,
        inactive: 23,
        inactiveTuner: 24,
    },
    guideNumbers: {
        hidden: '2.1',
        ten: '10.1',
        inactive: '3.1',
        inactiveTuner: '1.1',
    },
} as const;

export interface FakeTuner {
    server: Server;
    requests: string[];
    stop: () => Promise<void>;
}

interface TunerRequestOptions {
    delayed: boolean;
    payload: Buffer;
    path: string;
    response: ServerResponse;
    timers: Set<NodeJS.Timeout>;
}

function createPayload(): Buffer {
    const payload = Buffer.alloc(PACKET_SIZE * 2);

    for (let offset = 0; offset < payload.length; offset += PACKET_SIZE) {
        payload[offset] = MPEG_TS_SYNC_BYTE;
        payload[offset + 1] = MPEG_TS_PID_BYTE;
        payload[offset + 2] = MPEG_TS_HEADER_BYTE;
        payload[offset + 3] = MPEG_TS_HEADER_BYTE;
        for (let index = offset + PACKET_HEADER_LENGTH; index < offset + PACKET_SIZE; index += 1) {
            payload[index] = (index * PAYLOAD_MULTIPLIER + PAYLOAD_OFFSET) % BYTE_MODULO;
        }
    }

    return payload;
}

function handleTunerRequest({
    delayed,
    payload,
    path,
    response,
    timers,
}: TunerRequestOptions): void {
    const supportedPaths = ['/auto/v2.1', '/auto/v10.1'];
    if (!supportedPaths.includes(path)) {
        response.writeHead(smokeConfig.http.notFound);
        response.end();
        return;
    }

    response.writeHead(smokeConfig.http.ok, {
        'Content-Type': 'video/mpeg',
        'Content-Length': String(payload.length),
    });
    if (!delayed) {
        response.end(payload);
        return;
    }

    response.write(payload.subarray(0, PACKET_SIZE));
    const timer = setTimeout(() => {
        timers.delete(timer);
        if (!response.destroyed) {
            response.end(payload.subarray(PACKET_SIZE));
        }
    }, SLOW_STREAM_DELAY_MS);
    timers.add(timer);
    response.on('close', () => {
        clearTimeout(timer);
        timers.delete(timer);
    });
}

export function createFakeTuner(payload: Buffer): FakeTuner {
    const requests: string[] = [];
    const timers = new Set<NodeJS.Timeout>();
    let delayedStreamStarted = false;
    const server = createServer((request, response) => {
        const path = request.url ?? '/';
        requests.push(path);
        const delayed = path === '/auto/v10.1' && !delayedStreamStarted;
        if (delayed) {
            delayedStreamStarted = true;
        }
        handleTunerRequest({ delayed, payload, path, response, timers });
    });

    return {
        server,
        requests,
        stop: async () => {
            for (const timer of timers) {
                clearTimeout(timer);
            }
            timers.clear();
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

interface SeedOptions {
    dbPath: string;
    passwordHash: string;
    userId: string;
}

function seedChannelRows({ db, userId }: { db: Database.Database; userId: string }): void {
    const channel = smokeConfig.channelIds;
    const guide = smokeConfig.guideNumbers;
    const tuner = smokeConfig.tunerIds;
    const rows = [
        [channel.hidden, tuner.active, guide.hidden, 'Hidden Smoke Station', 1],
        [channel.ten, tuner.active, guide.ten, 'Smoke Station Ten', 1],
        [channel.inactive, tuner.active, guide.inactive, 'Inactive Smoke Station', 0],
        [channel.inactiveTuner, tuner.inactive, guide.inactiveTuner, 'Inactive Tuner Station', 1],
    ] as const;
    const insert = db.prepare(`
        INSERT INTO channels (
            id, fk_tuner, guideNumber, guideName, videoCodec, audioCodec,
            hd, url, is_active
        ) VALUES (?, ?, ?, ?, 'mpeg2video', 'ac3', 1, ?, ?)
    `);

    for (const [channelId, tunerId, guideNumber, guideName, isActive] of rows) {
        insert.run(
            channelId,
            tunerId,
            guideNumber,
            guideName,
            `${smokeConfig.tunerAddress}/auto/v${guideNumber}`,
            isActive,
        );
    }
    db.prepare(`
        INSERT INTO user_channel_preferences (user_id, channel_id, is_favorite, is_hidden)
        VALUES (?, ?, 0, 1)
    `).run(userId, smokeConfig.channelIds.hidden);
}

export async function seedDatabase({ dbPath, passwordHash, userId }: SeedOptions): Promise<void> {
    const db = new Database(dbPath);
    try {
        db.prepare(`
            INSERT INTO user (
                id, name, email, email_verified, username, display_username, role, is_active
            ) VALUES (?, ?, ?, 0, ?, ?, 'viewer', 1)
        `).run(
            userId,
            'M3U Smoke User',
            `${smokeConfig.username}@local.hdhomey.app`,
            smokeConfig.username,
            smokeConfig.username,
        );
        db.prepare(`
            INSERT INTO account (
                id, account_id, provider_id, user_id, password, updated_at
            ) VALUES (?, ?, 'credential', ?, ?, ?)
        `).run(randomUUID(), userId, userId, passwordHash, Date.now());
        db.prepare(`
            INSERT INTO tuners (id, name, path, is_active)
            VALUES (?, 'Smoke Active Tuner', ?, 1)
        `).run(smokeConfig.tunerIds.active, smokeConfig.tunerAddress);
        db.prepare(`
            INSERT INTO tuners (id, name, path, is_active)
            VALUES (?, 'Smoke Inactive Tuner', ?, 0)
        `).run(smokeConfig.tunerIds.inactive, smokeConfig.tunerAddress);
        seedChannelRows({ db, userId });
    } finally {
        db.close();
    }
}

export function setOwnerActive({
    dbPath,
    isActive,
    userId,
}: {
    dbPath: string;
    isActive: boolean;
    userId: string;
}): void {
    const db = new Database(dbPath);
    try {
        db.prepare('UPDATE user SET is_active = ? WHERE id = ?')
            .run(isActive ? 1 : 0, userId);
    } finally {
        db.close();
    }
}

export function createTransportPayload(): Buffer {
    return createPayload();
}
