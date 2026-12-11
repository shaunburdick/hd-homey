import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import { AuthRoles } from '@/lib/auth-roles';
import type { Session } from '@/lib/auth/types';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
}));

vi.mock('@/lib/auth/auth', () => ({
    auth: {
        api: {
            getSession: vi.fn(),
        },
    },
}));

vi.mock('next/headers', () => ({
    headers: vi.fn(() => Promise.resolve(new Headers())),
}));

vi.mock('next/cache', () => ({
    revalidatePath: vi.fn(),
}));

import { auth } from '@/lib/auth/auth';
import {
    forceRotatePlaylistKey,
    getMyPlaylistKey,
    rotateMyPlaylistKey,
} from './playlist-keys';
import { getOrCreatePlaylistKey, findPlaylistKeyOwner } from '@/lib/playlist-keys';
import { user } from '@/lib/database/schema';

const testDatabase = setupTestDatabase();
const OWNER_ID = 'playlist-owner';
const TARGET_ID = 'playlist-target';
const TEST_AUTH_SECRET = 'playlist-action-auth-secret';

function insertUser(id: string, role: AuthRoles) {
    testDb.insert(user).values({
        id,
        username: id,
        email: `${id}@local.hdhomey.app`,
        emailVerified: false,
        name: id,
        role,
        isActive: true,
    }).run();
}

function setSession(userId: string, role: AuthRoles) {
    const session: Session = {
        user: {
            id: userId,
            email: `${userId}@local.hdhomey.app`,
            emailVerified: false,
            name: userId,
            role,
            isActive: true,
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
        },
        session: {
            token: 'test-session-token',
            expiresAt: new Date(Date.now() + 60_000),
        },
    };
    vi.mocked(auth.api.getSession).mockResolvedValue(
        session as unknown as Awaited<ReturnType<typeof auth.api.getSession>>,
    );
}

describe('Playlist key actions', () => {
    beforeEach(async () => {
        vi.stubEnv('AUTH_SECRET', TEST_AUTH_SECRET);
        testDb = await testDatabase.refreshDb();
        insertUser(OWNER_ID, AuthRoles.Viewer);
        insertUser(TARGET_ID, AuthRoles.Viewer);
        vi.mocked(auth.api.getSession).mockResolvedValue(null);
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('returns only the signed-in owner key and recovers after AUTH_SECRET changes', async () => {
        setSession(OWNER_ID, AuthRoles.Viewer);
        const ownerKey = await getMyPlaylistKey();
        const targetKey = await getOrCreatePlaylistKey(TARGET_ID);

        vi.stubEnv('AUTH_SECRET', 'rotated-playlist-action-secret');
        const recoveredKey = await getMyPlaylistKey();

        expect(recoveredKey).not.toBe(ownerKey);
        expect(recoveredKey).not.toBe(targetKey);
        await expect(findPlaylistKeyOwner(ownerKey)).resolves.toBeNull();
        await expect(findPlaylistKeyOwner(recoveredKey)).resolves.toEqual({ userId: OWNER_ID });
        await expect(findPlaylistKeyOwner(targetKey)).resolves.toBeNull();
    });

    it('rotates only the signed-in owner key even if a different user ID is submitted', async () => {
        setSession(OWNER_ID, AuthRoles.Viewer);
        const ownerKey = await getOrCreatePlaylistKey(OWNER_ID);
        const targetKey = await getOrCreatePlaylistKey(TARGET_ID);
        const formData = new FormData();
        formData.set('userId', TARGET_ID);

        const result = await rotateMyPlaylistKey(
            { key: ownerKey, success: false, error: null },
            formData,
        );

        expect(result.success).toBe(true);
        expect(result.key).not.toBe(ownerKey);
        await expect(findPlaylistKeyOwner(ownerKey)).resolves.toBeNull();
        await expect(findPlaylistKeyOwner(targetKey)).resolves.toEqual({ userId: TARGET_ID });
    });

    it('allows Admin force-rotation without returning the other user key', async () => {
        setSession('playlist-admin', AuthRoles.Admin);
        insertUser('playlist-admin', AuthRoles.Admin);
        const oldKey = await getOrCreatePlaylistKey(TARGET_ID);
        const formData = new FormData();
        formData.set('userId', TARGET_ID);

        const result = await forceRotatePlaylistKey(
            { success: false, error: null },
            formData,
        );

        expect(result).toEqual({ success: true, error: null });
        expect(result).not.toHaveProperty('key');
        await expect(findPlaylistKeyOwner(oldKey)).resolves.toBeNull();
        const replacement = await getOrCreatePlaylistKey(TARGET_ID);
        await expect(findPlaylistKeyOwner(replacement)).resolves.toEqual({ userId: TARGET_ID });
    });

    it('rejects non-admin force-rotation without changing the target key', async () => {
        setSession(OWNER_ID, AuthRoles.Viewer);
        const targetKey = await getOrCreatePlaylistKey(TARGET_ID);
        const formData = new FormData();
        formData.set('userId', TARGET_ID);

        const result = await forceRotatePlaylistKey(
            { success: false, error: null },
            formData,
        );

        expect(result).toEqual({ success: false, error: 'Admin access required' });
        await expect(findPlaylistKeyOwner(targetKey)).resolves.toEqual({ userId: TARGET_ID });
    });
});
