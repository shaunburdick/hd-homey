import { expect, test, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { resetGuideMapCache } from '@/components/GuideLines';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import type { DB } from '@/lib/database/db';
import type { Session } from '@/lib/auth/types';
import { AuthRoles } from '@/lib/auth-roles';
import { channels, userChannelPreferences } from '@/lib/database/schema';

const { TEST_VIEWER_UUID } = vi.hoisted(() => ({
    TEST_VIEWER_UUID: 'test-viewer-uuid',
}));

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
    connection: vi.fn(() => ({})), // Required for auth.ts
}));

// Mock Better-Auth
vi.mock('@/lib/auth/auth', () => ({
    auth: {
        api: {
            getSession: vi.fn(() => Promise.resolve({
                session: {
                    id: 'test-session-id',
                    userId: TEST_VIEWER_UUID,
                    expiresAt: new Date(Date.now() + 86400000),
                    token: 'test-token',
                    ipAddress: '127.0.0.1',
                    userAgent: 'test-agent',
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
                user: {
                    id: TEST_VIEWER_UUID,
                    email: 'viewer@test.com',
                    username: 'viewer',
                    name: 'Test User',
                    role: AuthRoles.Viewer,
                    emailVerified: false,
                    image: null,
                    isActive: true,
                    createdAt: new Date(),
                    updatedAt: new Date(),
                },
            } as Session)),
        },
    },
}));

// Mock next/headers
vi.mock('next/headers', () => ({
    headers: vi.fn(() => Promise.resolve(new Headers())),
}));

const { refreshDb } = setupTestDatabase();

// Set up a fresh seeded database for each test
beforeEach(async () => {
    testDb = await refreshDb({ seed: true });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetGuideMapCache();
});

test('Page shows the welcome heading and hides Settings and the user count for viewers', async () => {
    const pageModule = await import('./page');
    const Page = pageModule.default;
    render(await Page());
    expect(screen.getByRole('heading', { level: 1, name: /Welcome back, Test User/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /Settings/ })).toBeNull();
    expect(screen.queryByText(/Users/)).toBeNull();
    const browseTunersLink = screen.getByRole('link', { name: /Browse Tuners/ });
    expect(browseTunersLink.getAttribute('href')).toBe('/tuners');
    expect(screen.queryByRole('link', { name: /About/ })).toBeNull();
    expect(screen.getByText(/1 Tuner/)).toBeDefined();
    expect(screen.getByText(/2 Channels/)).toBeDefined();
});

test('shows a favorite tile linking to the channel detail page', async () => {
    const [seededChannel] = testDb.select().from(channels).all();
    testDb.insert(userChannelPreferences).values({
        userId: TEST_VIEWER_UUID,
        channelId: seededChannel.id,
        isFavorite: true,
        isHidden: false,
    }).run();

    const pageModule = await import('./page');
    const Page = pageModule.default;
    render(await Page());

    const favoriteLink = screen.getByRole('link', { name: 'View WSTMNBC channel details' });
    expect(favoriteLink.getAttribute('href')).toBe(
        `/tuners/${seededChannel.fk_tuner}/channel/${seededChannel.id}`
    );
    expect(screen.getByRole('heading', { level: 2, name: /Your favorites/ })).toBeDefined();
    expect(screen.getByText('Test HDHomeRun')).toBeDefined();
});

test('shows now/next guide lines on a favorite channel when guide data arrives', async () => {
    const [seededChannel] = testDb.select().from(channels).all();
    testDb.insert(userChannelPreferences).values({
        userId: TEST_VIEWER_UUID,
        channelId: seededChannel.id,
        isFavorite: true,
        isHidden: false,
    }).run();

    const nowSeconds = Math.floor(Date.now() / 1000);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({
        data: {
            [seededChannel.guideNumber]: {
                now: {
                    title: 'Evening News',
                    start: nowSeconds - 600,
                    stop: nowSeconds + 1800,
                },
                next: {
                    title: 'Late Show',
                    start: nowSeconds + 1800,
                    stop: nowSeconds + 5400,
                },
            },
        },
    }))));

    const pageModule = await import('./page');
    const Page = pageModule.default;
    render(await Page());

    await waitFor(() => {
        expect(screen.getByText('Evening News')).toBeDefined();
    });
    expect(screen.getByText(/Next: Late Show/)).toBeDefined();
    const favoriteLink = screen.getByRole('link', { name: 'View WSTMNBC channel details' });
    expect(favoriteLink.getAttribute('href')).toBe(
        `/tuners/${seededChannel.fk_tuner}/channel/${seededChannel.id}`
    );
});

test('shows the no-favorites line when the user has no favorites', async () => {
    const pageModule = await import('./page');
    const Page = pageModule.default;
    render(await Page());

    expect(screen.getByText(/No favorites yet/)).toBeDefined();
    expect(screen.queryByRole('link', { name: /channel details/ })).toBeNull();
    const starLink = screen.getByRole('link', { name: /Star a channel/ });
    expect(starLink.getAttribute('href')).toBe('/tuners');
});
