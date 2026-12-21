import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import type { DB } from '@/lib/database/db';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import { AuthRoles } from '@/lib/auth-roles';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
    connection: vi.fn(() => ({})),
}));

vi.mock('@/lib/logger', () => ({
    default: {
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
        debug: vi.fn(),
    },
}));

const mockGetSessionImpl = vi.fn();
vi.mock('@/lib/auth/auth', () => ({
    auth: {
        api: {
            getSession: (...args: unknown[]) => mockGetSessionImpl(...args),
        },
    },
}));

vi.mock('next/headers', () => ({
    headers: vi.fn(() => new Headers()),
}));

const testDatabase = setupTestDatabase();
const TEST_USER_ID = 'test-admin-uuid';
const TEST_URL = 'http://localhost:3000/api/preferences/channels';

function createMockSession() {
    return {
        user: {
            id: TEST_USER_ID,
            username: 'admin',
            name: 'Admin User',
            email: 'admin@local.hdhomey.app',
            emailVerified: false,
            role: AuthRoles.Admin,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
        },
        session: { id: 'session-1', userId: TEST_USER_ID },
    };
}

function postRequest(body: unknown): NextRequest {
    return new NextRequest(TEST_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
}

async function firstChannelId(): Promise<number> {
    const channel = await testDb.query.channels.findFirst();
    if (channel === null || channel === undefined) {
        throw new Error('Seed data did not include a channel');
    }
    return channel.id;
}

describe('POST /api/preferences/channels', () => {
    beforeEach(async () => {
        testDb = await testDatabase.refreshDb({ seed: true });
        vi.clearAllMocks();
        mockGetSessionImpl.mockResolvedValue(createMockSession());
    });

    it('persists a favorite for an active channel', async () => {
        const channelId = await firstChannelId();
        const response = await POST(postRequest({ channelId, isFavorite: true }));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json).toMatchObject({ success: true, isFavorite: true, isHidden: false });

        const preference = await testDb.query.userChannelPreferences.findFirst();
        expect(preference?.isFavorite).toBe(true);
        expect(preference?.isHidden).toBe(false);
    });

    it('un-hides a channel when it becomes a favorite', async () => {
        const channelId = await firstChannelId();
        const { userChannelPreferences } = await import('@/lib/database/schema');
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId,
            isFavorite: false,
            isHidden: true,
        }).run();

        const response = await POST(postRequest({ channelId, isFavorite: true }));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json).toMatchObject({ success: true, isFavorite: true, isHidden: false });
    });

    it('preserves hidden state when unfavoriting', async () => {
        const channelId = await firstChannelId();
        const { userChannelPreferences } = await import('@/lib/database/schema');
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId,
            isFavorite: false,
            isHidden: true,
        }).run();

        const response = await POST(postRequest({ channelId, isFavorite: false }));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json).toMatchObject({ success: true, isFavorite: false, isHidden: true });
    });

    it('un-favorites a channel when hiding it and persists both flags', async () => {
        const channelId = await firstChannelId();
        const { userChannelPreferences } = await import('@/lib/database/schema');
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId,
            isFavorite: true,
            isHidden: false,
        }).run();

        const response = await POST(postRequest({ channelId, isHidden: true }));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json).toMatchObject({ success: true, channelId, isFavorite: false, isHidden: true });

        const preference = await testDb.query.userChannelPreferences.findFirst();
        expect(preference?.isFavorite).toBe(false);
        expect(preference?.isHidden).toBe(true);
    });

    it('clears hidden state when unhiding a channel', async () => {
        const channelId = await firstChannelId();
        const { userChannelPreferences } = await import('@/lib/database/schema');
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId,
            isFavorite: false,
            isHidden: true,
        }).run();

        const response = await POST(postRequest({ channelId, isHidden: false }));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json).toMatchObject({ success: true, channelId, isFavorite: false, isHidden: false });
    });

    it('rejects a request that is both favorite and hidden', async () => {
        const channelId = await firstChannelId();

        const response = await POST(
            postRequest({ channelId, isFavorite: true, isHidden: true })
        );

        expect(response.status).toBe(400);
    });

    it('rejects a request with neither flag', async () => {
        const channelId = await firstChannelId();

        const response = await POST(postRequest({ channelId }));

        expect(response.status).toBe(400);
    });

    it('returns 401 when not authenticated', async () => {
        mockGetSessionImpl.mockResolvedValue(null);
        const channelId = await firstChannelId();

        const response = await POST(postRequest({ channelId, isFavorite: true }));

        expect(response.status).toBe(401);
    });

    it('returns 404 for a channel that does not exist', async () => {
        const response = await POST(postRequest({ channelId: 999_999, isFavorite: true }));

        expect(response.status).toBe(404);
    });
});

describe('GET /api/preferences/channels', () => {
    beforeEach(async () => {
        testDb = await testDatabase.refreshDb({ seed: true });
        vi.clearAllMocks();
        mockGetSessionImpl.mockResolvedValue(createMockSession());
    });

    it('reads back a hidden channel after hiding it', async () => {
        const channelId = await firstChannelId();
        const { userChannelPreferences } = await import('@/lib/database/schema');
        testDb.insert(userChannelPreferences).values({
            userId: TEST_USER_ID,
            channelId,
            isFavorite: true,
            isHidden: false,
        }).run();

        const postResponse = await POST(postRequest({ channelId, isHidden: true }));
        expect(postResponse.status).toBe(200);

        const response = await GET(new NextRequest(TEST_URL));
        const json = await response.json();

        expect(response.status).toBe(200);
        expect(json.data).toContainEqual(
            expect.objectContaining({
                channelId,
                isFavorite: false,
                isHidden: true,
            })
        );
    });
});
