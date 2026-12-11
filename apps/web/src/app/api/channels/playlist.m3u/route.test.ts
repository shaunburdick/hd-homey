import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import Config from '@/lib/config';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

import { getOrCreatePlaylistKey } from '@/lib/playlist-keys';
import { channels, tuners, user, userChannelPreferences } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'playlist-route-owner';
const TEST_AUTH_SECRET = 'playlist-route-auth-secret';
const ORIGINAL_PROXY_HOST = Config.PROXY_HOST;

function createTuner({
    name,
    isActive = true,
    deletedAt = null,
}: {
    name: string;
    isActive?: boolean;
    deletedAt?: Date | null;
}) {
    return testDb.insert(tuners).values({
        name,
        path: `http://${name.toLowerCase().replaceAll(' ', '-')}.local`,
        is_active: isActive,
        deleted_at: deletedAt,
    }).returning().get();
}

function createChannel({
    tunerId,
    guideNumber,
    guideName,
    isActive = true,
    deletedAt = null,
}: {
    tunerId: number;
    guideNumber: string;
    guideName: string;
    isActive?: boolean;
    deletedAt?: Date | null;
}) {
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
        const activeTuner = createTuner({ name: 'Active One' });
        const secondActiveTuner = createTuner({ name: 'Active Two' });
        const inactiveTuner = createTuner({ name: 'Inactive', isActive: false });
        const deletedTuner = createTuner({
            name: 'Deleted',
            isActive: false,
            deletedAt: new Date(),
        });
        const hiddenChannel = createChannel({
            tunerId: activeTuner.id,
            guideNumber: '2.1',
            guideName: 'Hidden Station',
        });
        const duplicateGuideChannel = createChannel({
            tunerId: secondActiveTuner.id,
            guideNumber: '2.1',
            guideName: 'Other Station',
        });
        const laterChannel = createChannel({
            tunerId: activeTuner.id,
            guideNumber: '10.1',
            guideName: 'Later Station',
        });
        createChannel({
            tunerId: activeTuner.id,
            guideNumber: '1.1',
            guideName: 'Inactive Channel',
            isActive: false,
        });
        createChannel({
            tunerId: inactiveTuner.id,
            guideNumber: '0.1',
            guideName: 'Inactive Tuner Channel',
        });
        createChannel({
            tunerId: deletedTuner.id,
            guideNumber: '0.2',
            guideName: 'Deleted Tuner Channel',
        });
        createChannel({
            tunerId: activeTuner.id,
            guideNumber: '0.3',
            guideName: 'Deleted Channel',
            deletedAt: new Date(),
        });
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
