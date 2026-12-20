import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOrCreatePlaylistKey } from './playlist-keys';
import { authorizeStreamCredential } from './stream-credential';
import { generateStreamToken } from './stream-token';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

import { user } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'stream-credential-owner';
const TEST_AUTH_SECRET = 'stream-credential-auth-secret';

describe('Stream credentials', () => {
    beforeEach(async () => {
        vi.stubEnv('AUTH_SECRET', TEST_AUTH_SECRET);
        vi.stubEnv('HD_HOMEY_STREAM_TOKEN_EXPIRY', '43200');
        testDb = await testDatabase.refreshDb();
        testDb.insert(user).values({
            id: TEST_USER_ID,
            username: TEST_USER_ID,
            email: `${TEST_USER_ID}@local.hdhomey.app`,
            emailVerified: false,
            name: 'Stream Credential User',
            role: AuthRoles.Viewer,
            isActive: true,
        }).run();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
    });

    it('accepts a per-user key and an existing stream token through the same credential input', async () => {
        const key = await getOrCreatePlaylistKey(TEST_USER_ID);
        const streamToken = await generateStreamToken(4, 9);

        await expect(authorizeStreamCredential({
            credential: key,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toEqual({
            tunerId: 4,
            channelId: 9,
            credentialType: 'playlist-key',
        });
        await expect(authorizeStreamCredential({
            credential: streamToken,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toEqual({
            tunerId: 4,
            channelId: 9,
            credentialType: 'stream-token',
        });
    });

    it('rejects missing, invalid, expired, and resource-mismatched credentials', async () => {
        const streamToken = await generateStreamToken(4, 9);

        await expect(authorizeStreamCredential({
            credential: null,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toBeNull();
        await expect(authorizeStreamCredential({
            credential: 'invalid-key',
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toBeNull();
        await expect(authorizeStreamCredential({
            credential: streamToken,
            tunerIdParam: '4',
            channelIdParam: '10',
        })).resolves.toBeNull();

        vi.useFakeTimers();
        vi.setSystemTime(new Date(Date.now() + 13 * 60 * 60 * 1000));
        await expect(authorizeStreamCredential({
            credential: streamToken,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toBeNull();
    });

    it('continues authorizing playlist entries after the 12-hour token window', async () => {
        const key = await getOrCreatePlaylistKey(TEST_USER_ID);
        const expiredStreamToken = await generateStreamToken(4, 9);

        vi.useFakeTimers();
        vi.setSystemTime(new Date(Date.now() + 13 * 60 * 60 * 1000));

        await expect(authorizeStreamCredential({
            credential: expiredStreamToken,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toBeNull();
        await expect(authorizeStreamCredential({
            credential: key,
            tunerIdParam: '4',
            channelIdParam: '9',
        })).resolves.toEqual({
            tunerId: 4,
            channelId: 9,
            credentialType: 'playlist-key',
        });
    });
});
