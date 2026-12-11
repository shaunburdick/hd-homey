import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import Config from '@/lib/config';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

import { GET } from './route';
import { getOrCreatePlaylistKey } from '@/lib/playlist-keys';
import { channels, tuners, user, userChannelPreferences } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'playlist-route-owner';
const TEST_AUTH_SECRET = 'playlist-route-auth-secret';
const ORIGINAL_PROXY_HOST = Config.PROXY_HOST;

function createTuner(
    name: string,
    isActive = true,
    deletedAt: Date | null = null,
) {
    return testDb.insert(tuners).values({
        name,
        path: `http://${name.toLowerCase().replaceAll(' ', '-')}.local`,
        is_active: isActive,
        deleted_at: deletedAt,
    }).returning().get();
}

function createChannel(
    tunerId: number,
    guideNumber: string,
    guideName: string,
    isActive = true,
    deletedAt: Date | null = null,
) {
    return testDb.insert(channels).values({
        fk_tuner: tunerId,
        guideNumber,
        guideName,
        videoCodec: 'H264',
        audioCodec: 'AAC',
        hd: 1,
        url: `http://tuner.local:5004/auto/v${guideNumber}`,
        is_active: isActive,
        deleted_at: deletedAt,
    }).returning().get();
}

describe('M3U playlist route', () => {
    beforeEach(async () => {
        vi.stubEnv('AUTH_SECRET', TEST_AUTH_SECRET);
        vi.stubEnv('HD_HOMEY_BASE_PATH', '/hd-homey');
        Config.PROXY_HOST = 'https://proxy.example';
        testDb = await testDatabase.refreshDb();
        testDb.insert(user).values({
            id: TEST_USER_ID,
            username: TEST_USER_ID,
            email: `${TEST_USER_ID}@local.hdhomey.app`,
            emailVerified: false,
            name: 'Playlist Route User',
            role: AuthRoles.Viewer,
            isActive: true,
        }).run();
    });

    afterEach(() => {
        Config.PROXY_HOST = ORIGINAL_PROXY_HOST;
        vi.unstubAllEnvs();
    });

    it('returns an ordered M3U with absolute proxy URLs for the active unified lineup', async () => {
        const activeTuner = createTuner('Active One');
        const secondActiveTuner = createTuner('Active Two');
        const inactiveTuner = createTuner('Inactive', false);
        const deletedTuner = createTuner('Deleted', false, new Date());
        const hiddenChannel = createChannel(activeTuner.id, '2.1', 'Hidden Station');
        const duplicateGuideChannel = createChannel(secondActiveTuner.id, '2.1', 'Other Station');
        const laterChannel = createChannel(activeTuner.id, '10.1', 'Later Station');
        createChannel(activeTuner.id, '1.1', 'Inactive Channel', false);
        createChannel(inactiveTuner.id, '0.1', 'Inactive Tuner Channel');
        createChannel(deletedTuner.id, '0.2', 'Deleted Tuner Channel');
        createChannel(activeTuner.id, '0.3', 'Deleted Channel', true, new Date());
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId: hiddenChannel.id,
            isFavorite: false,
            isHidden: true,
        }).run();

        const key = await getOrCreatePlaylistKey(TEST_USER_ID);
        const request = new NextRequest(
            new URL(`http://internal.local/api/channels/playlist.m3u?token=${key}`),
        );
        const response = await GET(request);
        const body = await response.text();

        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('audio/x-mpegurl; charset=utf-8');
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(body.split('\n')).toEqual([
            '#EXTM3U',
            '#EXTINF:-1,2.1 - Hidden Station',
            `https://proxy.example/hd-homey/tuners/${activeTuner.id}/channel/${hiddenChannel.id}/stream?token=${key}`,
            '#EXTINF:-1,2.1 - Other Station',
            `https://proxy.example/hd-homey/tuners/${secondActiveTuner.id}/channel/${duplicateGuideChannel.id}/stream?token=${key}`,
            '#EXTINF:-1,10.1 - Later Station',
            `https://proxy.example/hd-homey/tuners/${activeTuner.id}/channel/${laterChannel.id}/stream?token=${key}`,
            '',
        ]);
    });

    it('rejects a missing playlist key with 401 and an invalid key with 403', async () => {
        const missingCredentialRequest = new NextRequest(
            new URL('http://internal.local/api/channels/playlist.m3u'),
        );
        const invalidCredentialRequest = new NextRequest(
            new URL('http://internal.local/api/channels/playlist.m3u?token=invalid'),
        );

        const missingCredentialResponse = await GET(missingCredentialRequest);
        const invalidCredentialResponse = await GET(invalidCredentialRequest);

        expect(missingCredentialResponse.status).toBe(401);
        expect(invalidCredentialResponse.status).toBe(403);
    });
});
