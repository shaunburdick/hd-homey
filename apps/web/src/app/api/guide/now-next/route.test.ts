import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { clearGuideCache } from '@/lib/guide/server';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import type { DB } from '@/lib/database/db';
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
const ENDPOINT_URL = 'http://localhost:3000/api/guide/now-next';
const FIXTURE_DEVICE_AUTH = 'fixture-device-auth-value';
const NOW_TITLE = 'Evening News';
const NOW_SECONDS = Math.floor(Date.now() / 1000);

/** Recorded Guide API sample in the documented shape, straddling `now`. */
function recordedGuideSample() {
    return [
        {
            GuideNumber: '3.1',
            GuideName: 'WSTMNBC',
            ImageURL: 'https://img.hdhomerun.com/channels/US30817.png',
            Guide: [
                {
                    StartTime: NOW_SECONDS - 1800,
                    EndTime: NOW_SECONDS + 1800,
                    Title: NOW_TITLE,
                    EpisodeNumber: 'S01E06',
                    EpisodeTitle: 'Headlines',
                    Synopsis: 'The day in review.',
                    SeriesID: 'C22213607ENALMC',
                },
                {
                    StartTime: NOW_SECONDS + 1800,
                    EndTime: NOW_SECONDS + 5400,
                    Title: 'Late Show',
                },
            ],
        },
        {
            GuideNumber: '9.9',
            GuideName: 'UNKNOWN',
            Guide: [],
        },
    ];
}

interface UpstreamSpy {
    guideCalls: number;
    guideUrls: string[];
}

function stubUpstreamFetch(spy: UpstreamSpy, mode: 'ok' | 'fail' = 'ok'): void {
    vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
            const url = input instanceof URL ? input.href : String(input);
            if (url.includes('discover.json')) {
                return Response.json({ DeviceAuth: FIXTURE_DEVICE_AUTH });
            }
            if (url.includes('api.hdhomerun.com/api/guide')) {
                spy.guideCalls += 1;
                spy.guideUrls.push(url);
                if (mode === 'fail') {
                    throw new Error('network down');
                }
                return Response.json(recordedGuideSample());
            }
            throw new Error(`Unexpected fetch: ${url}`);
        })
    );
}

function createMockSession() {
    return {
        user: {
            id: 'test-admin-uuid',
            username: 'admin',
            name: 'Admin User',
            email: 'admin@local.hdhomey.app',
            emailVerified: false,
            role: AuthRoles.Admin,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
        },
        session: { id: 'session-1', userId: 'test-admin-uuid' },
    };
}

function getRequest(): NextRequest {
    return new NextRequest(ENDPOINT_URL);
}

describe('GET /api/guide/now-next', () => {
    beforeEach(async () => {
        testDb = await testDatabase.refreshDb({ seed: true });
        vi.clearAllMocks();
        clearGuideCache();
        mockGetSessionImpl.mockResolvedValue(createMockSession());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        clearGuideCache();
    });

    it('returns now and next entries keyed by guide number from a recorded sample', async () => {
        stubUpstreamFetch({ guideCalls: 0, guideUrls: [] });

        const response = await GET(getRequest());
        expect(response.status).toBe(200);

        const body = await response.json() as {
            data: Record<string, {
                now: { title: string; start: number; stop: number };
                next: { title: string; start: number; stop: number } | null;
            }>;
        };
        expect(body.data['3.1'].now).toEqual({
            title: NOW_TITLE,
            start: NOW_SECONDS - 1800,
            stop: NOW_SECONDS + 1800,
        });
        expect(body.data['3.1'].next).toEqual({
            title: 'Late Show',
            start: NOW_SECONDS + 1800,
            stop: NOW_SECONDS + 5400,
        });
        expect(body.data['9.9']).toBeUndefined();
        expect(response.headers.get('cache-control')).toContain('max-age=600');
    });

    it('never exposes the fixture DeviceAuth in the response body or headers', async () => {
        const spy: UpstreamSpy = { guideCalls: 0, guideUrls: [] };
        stubUpstreamFetch(spy);

        const response = await GET(getRequest());
        const bodyText = await response.text();

        expect(spy.guideCalls).toBe(1);
        expect(new URL(spy.guideUrls[0]).searchParams.get('DeviceAuth')).toBe(FIXTURE_DEVICE_AUTH);
        expect(bodyText).not.toContain(FIXTURE_DEVICE_AUTH);
        for (const [name, value] of response.headers.entries()) {
            expect(`${name}: ${value}`).not.toContain(FIXTURE_DEVICE_AUTH);
        }
    });

    it('serves the second request within the cache window without refetching upstream', async () => {
        const spy: UpstreamSpy = { guideCalls: 0, guideUrls: [] };
        stubUpstreamFetch(spy);

        const first = await GET(getRequest());
        const second = await GET(getRequest());

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
        expect(spy.guideCalls).toBe(1);
    });

    it('returns an empty guide with no-store when the upstream fetch fails', async () => {
        stubUpstreamFetch({ guideCalls: 0, guideUrls: [] }, 'fail');

        const response = await GET(getRequest());

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: {} });
        expect(response.headers.get('cache-control')).toBe('no-store');
    });

    it('rejects requests without an authenticated session', async () => {
        mockGetSessionImpl.mockResolvedValue(null);
        const spy: UpstreamSpy = { guideCalls: 0, guideUrls: [] };
        stubUpstreamFetch(spy);

        const response = await GET(getRequest());

        expect(response.status).toBe(401);
        expect(spy.guideCalls).toBe(0);
        const bodyText = await response.text();
        expect(bodyText).not.toContain(NOW_TITLE);
    });
});
