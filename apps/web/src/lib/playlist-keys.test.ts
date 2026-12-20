import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
    decryptPlaylistKey,
    findPlaylistKeyOwner,
    getOrCreatePlaylistKey,
    rotatePlaylistKey,
} from './playlist-keys';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

import { playlistKeys, user } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'playlist-key-owner';
const INITIAL_AUTH_SECRET = 'playlist-key-secret-a'.repeat(3);

function insertUser(id: string, isActive = true) {
    testDb.insert(user).values({
        id,
        username: id,
        email: `${id}@local.hdhomey.app`,
        emailVerified: false,
        name: 'Playlist Key User',
        role: AuthRoles.Viewer,
        isActive,
    }).run();
}

describe('Playlist keys', () => {
    beforeEach(async () => {
        vi.stubEnv('AUTH_SECRET', INITIAL_AUTH_SECRET);
        testDb = await testDatabase.refreshDb();
        insertUser(TEST_USER_ID);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('persists an encrypted owner key and returns the same key on later access', async () => {
        const key = await getOrCreatePlaylistKey(TEST_USER_ID);
        const storedKey = testDb.select()
            .from(playlistKeys)
            .where(eq(playlistKeys.userId, TEST_USER_ID))
            .get();

        expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(storedKey).toBeDefined();
        expect(storedKey?.keyDigest).not.toBe(key);
        expect(storedKey?.encryptedKey).not.toContain(key);
        expect(decryptPlaylistKey(storedKey?.encryptedKey ?? '')).toBe(key);
        await expect(getOrCreatePlaylistKey(TEST_USER_ID)).resolves.toBe(key);
    });

    it('replaces an undecryptable key after AUTH_SECRET changes and rejects the old credential', async () => {
        const oldKey = await getOrCreatePlaylistKey(TEST_USER_ID);
        vi.stubEnv('AUTH_SECRET', 'playlist-key-secret-b'.repeat(3));

        await expect(findPlaylistKeyOwner(oldKey)).resolves.toBeNull();
        const recoveredKey = await getOrCreatePlaylistKey(TEST_USER_ID);

        expect(recoveredKey).not.toBe(oldKey);
        await expect(findPlaylistKeyOwner(oldKey)).resolves.toBeNull();
        await expect(findPlaylistKeyOwner(recoveredKey)).resolves.toEqual({
            userId: TEST_USER_ID,
        });
    });

    it('replaces a missing or corrupted key without surfacing a decryption error', async () => {
        const firstKey = await getOrCreatePlaylistKey(TEST_USER_ID);
        testDb.delete(playlistKeys).where(eq(playlistKeys.userId, TEST_USER_ID)).run();

        const replacementForMissingRow = await getOrCreatePlaylistKey(TEST_USER_ID);
        expect(replacementForMissingRow).not.toBe(firstKey);

        testDb.update(playlistKeys)
            .set({ encryptedKey: 'unreadable-envelope' })
            .where(eq(playlistKeys.userId, TEST_USER_ID))
            .run();
        const replacementForCorruption = await getOrCreatePlaylistKey(TEST_USER_ID);

        expect(replacementForCorruption).not.toBe(replacementForMissingRow);
        await expect(findPlaylistKeyOwner(replacementForCorruption)).resolves.toEqual({
            userId: TEST_USER_ID,
        });
    });

    it('invalidates the previous credential when the owner rotates their key', async () => {
        const oldKey = await getOrCreatePlaylistKey(TEST_USER_ID);
        const newKey = await rotatePlaylistKey(TEST_USER_ID);

        expect(newKey).not.toBe(oldKey);
        await expect(findPlaylistKeyOwner(oldKey)).resolves.toBeNull();
        await expect(findPlaylistKeyOwner(newKey)).resolves.toEqual({
            userId: TEST_USER_ID,
        });
    });

    it('rejects keys owned by inactive users', async () => {
        insertUser('inactive-user', false);
        const key = await getOrCreatePlaylistKey('inactive-user');

        await expect(findPlaylistKeyOwner(key)).resolves.toBeNull();
    });
});
