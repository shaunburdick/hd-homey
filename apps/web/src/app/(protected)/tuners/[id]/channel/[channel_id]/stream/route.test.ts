import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

import { HDTuner } from '@/lib/hdhr/tuner';
import { getOrCreatePlaylistKey } from '@/lib/playlist-keys';
import { generateStreamToken } from '@/lib/stream-token';
import { channels, tuners, user } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'stream-route-owner';
const TEST_AUTH_SECRET = 'stream-route-auth-secret';

describe('MPEG-TS stream route', () => {
    let tunerId: number;
    let channelId: number;
    let upstream: IncomingMessage;

    beforeEach(async () => {
        vi.stubEnv('AUTH_SECRET', TEST_AUTH_SECRET);
        vi.stubEnv('HD_HOMEY_STREAM_TOKEN_EXPIRY', '43200');
        testDb = await testDatabase.refreshDb();
        testDb.insert(user).values({
            id: TEST_USER_ID,
            username: TEST_USER_ID,
            email: `${TEST_USER_ID}@local.hdhomey.app`,
            emailVerified: false,
            name: 'Stream Route User',
            role: AuthRoles.Viewer,
            isActive: true,
        }).run();
        const tuner = testDb.insert(tuners).values({
            name: 'Stream Route Tuner',
            path: 'http://127.0.0.1',
            is_active: true,
        }).returning().get();
        const channel = testDb.insert(channels).values({
            fk_tuner: tuner.id,
            guideNumber: '3.1',
            guideName: 'Test Channel',
            videoCodec: 'H264',
            audioCodec: 'AAC',
            hd: 1,
            url: 'http://127.0.0.1:5004/auto/v3.1',
            is_active: true,
        }).returning().get();
        tunerId = tuner.id;
        channelId = channel.id;
        upstream = Object.assign(new Readable({
            read() {
                this.pause();
            },
        }), {
            headers: { 'content-type': 'video/mpeg' },
        }) as unknown as IncomingMessage;
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    async function requestStream(token: string): Promise<Response> {
        const request = new NextRequest(
            new URL(`http://localhost:3000/tuners/${tunerId}/channel/${channelId}/stream?token=${encodeURIComponent(token)}`),
        );
        return await GET(request, {
            params: Promise.resolve({
                id: String(tunerId),
                channel_id: String(channelId),
            }),
        });
    }

    it('serves a stream with a per-user playlist key', async () => {
        const key = await getOrCreatePlaylistKey(TEST_USER_ID);
        const streamSpy = vi.spyOn(HDTuner.prototype, 'stream').mockResolvedValue(upstream);
        const response = await requestStream(key);

        expect(response.status).toBe(200);
        expect(streamSpy).toHaveBeenCalledWith('3.1');
    });

    it('keeps an admitted stream open after its 12-hour HMAC token expires', async () => {
        const streamToken = await generateStreamToken(tunerId, channelId);
        vi.spyOn(HDTuner.prototype, 'stream').mockResolvedValue(upstream);
        const response = await requestStream(streamToken);
        expect(response.status).toBe(200);

        vi.useFakeTimers();
        vi.setSystemTime(new Date(Date.now() + 13 * 60 * 60 * 1000));
        upstream.push(Buffer.from('still playing'));

        const reader = response.body?.getReader();
        if (reader === undefined) {
            throw new Error('Stream response did not include a body');
        }
        const chunk = await reader.read();
        expect(chunk.done).toBe(false);
        expect(new TextDecoder().decode(chunk.value)).toBe('still playing');
        upstream.push(null);
    });
});
