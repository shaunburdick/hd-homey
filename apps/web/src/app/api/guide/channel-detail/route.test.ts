import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getNowNext } from '../now-next/route';
import { GET } from './route';
import { clearGuideCache, GUIDE_TONIGHT_LIMIT } from '@/lib/guide/server';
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
const ENDPOINT_URL = 'http://localhost:3000/api/guide/channel-detail?guideNumber=3.1';
const NOW_TITLE = 'Evening News';
const FIRST_TONIGHT_TITLE = 'Tonight One';
const POSTER_URL = 'https://img.hdhomerun.com/programs/poster.jpg';
const CHANNEL_IMAGE_URL = 'https://img.hdhomerun.com/channels/US30817.png';

/** Today at local noon, so tonight's local-midnight bound is unambiguous. */
const noon = new Date();
noon.setHours(12, 0, 0, 0);

function secondsAt(hour: number, dayOffset = 0): number {
    const at = new Date(noon);
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, 0, 0, 0);
    return Math.floor(at.getTime() / 1000);
}

interface RichProgramFixture {
    StartTime: number;
    EndTime: number;
    Title: string;
    EpisodeNumber?: string;
    EpisodeTitle?: string;
    Synopsis?: string;
    SeriesID?: string;
    ImageURL?: string;
    Filter?: string | string[];
}

function tonightProgram(hour: number, title: string): RichProgramFixture {
    return { StartTime: secondsAt(hour), EndTime: secondsAt(hour + 1), Title: title };
}

/** Recorded Guide API sample with rich fields on the on-now program. */
function richGuideSample(posterUrl: string | undefined = POSTER_URL) {
    const nowProgram: RichProgramFixture = {
        StartTime: secondsAt(11),
        EndTime: secondsAt(13),
        Title: NOW_TITLE,
        EpisodeNumber: 'S01E06',
        EpisodeTitle: 'Headlines',
        Synopsis: 'The day in review.',
        SeriesID: 'C22213607ENALMC',
        Filter: 'Drama',
    };
    if (posterUrl !== undefined) {
        nowProgram.ImageURL = posterUrl;
    }
    return [
        {
            GuideNumber: '3.1',
            GuideName: 'WSTMNBC',
            ImageURL: CHANNEL_IMAGE_URL,
            Guide: [
                tonightProgram(10, 'Morning Show'),
                nowProgram,
                tonightProgram(13, FIRST_TONIGHT_TITLE),
                tonightProgram(14, 'Tonight Two'),
                tonightProgram(15, 'Tonight Three'),
                tonightProgram(16, 'Tonight Four'),
                tonightProgram(17, 'Tonight Five'),
                tonightProgram(18, 'Tonight Six'),
                tonightProgram(19, 'Tonight Seven'),
                {
                    StartTime: secondsAt(1, 1),
                    EndTime: secondsAt(2, 1),
                    Title: 'Tomorrow Early',
                },
            ],
        },
    ];
}

interface UpstreamSpy {
    guideCalls: number;
}

function stubUpstreamFetch(options: {
    spy: UpstreamSpy;
    sample: unknown[];
    mode?: 'ok' | 'fail';
}): void {
    const { spy, sample, mode = 'ok' } = options;
    vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
            const url = input instanceof URL ? input.href : String(input);
            if (url.includes('discover.json')) {
                return Response.json({ DeviceAuth: 'fixture-device-auth-value' });
            }
            if (url.includes('api.hdhomerun.com/api/guide')) {
                spy.guideCalls += 1;
                if (mode === 'fail') {
                    throw new Error('network down');
                }
                return Response.json(sample);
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

interface DetailBody {
    data: {
        now: {
            title: string;
            start: number;
            stop: number;
            episodeNumber?: string;
            episodeTitle?: string;
            synopsis?: string;
            seriesId?: string;
            genres?: string[];
            posterUrl?: string;
        };
        next: { title: string; start: number; stop: number } | null;
        tonight: { title: string; start: number; stop: number }[];
    } | null;
}

describe('GET /api/guide/channel-detail', () => {
    beforeEach(async () => {
        testDb = await testDatabase.refreshDb({ seed: true });
        vi.clearAllMocks();
        clearGuideCache();
        vi.useFakeTimers();
        vi.setSystemTime(new Date(noon));
        mockGetSessionImpl.mockResolvedValue(createMockSession());
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        clearGuideCache();
    });

    it('maps the rich fields of the on-now program and bounds tonight (AC-009, AC-013)', async () => {
        const spy: UpstreamSpy = { guideCalls: 0 };
        stubUpstreamFetch({ spy, sample: richGuideSample() });

        const response = await GET(new NextRequest(ENDPOINT_URL));
        expect(response.status).toBe(200);
        const body = await response.json() as DetailBody;

        expect(body.data?.now).toEqual({
            title: NOW_TITLE,
            start: secondsAt(11),
            stop: secondsAt(13),
            episodeNumber: 'S01E06',
            episodeTitle: 'Headlines',
            synopsis: 'The day in review.',
            seriesId: 'C22213607ENALMC',
            genres: ['Drama'],
            posterUrl: POSTER_URL,
        });
        expect(body.data?.now.posterUrl).not.toBe(CHANNEL_IMAGE_URL);
        expect(body.data?.next).toEqual({
            title: FIRST_TONIGHT_TITLE,
            start: secondsAt(13),
            stop: secondsAt(14),
        });

        expect(body.data?.tonight).toHaveLength(GUIDE_TONIGHT_LIMIT);
        expect(body.data?.tonight.map((program) => program.title)).toEqual([
            FIRST_TONIGHT_TITLE,
            'Tonight Two',
            'Tonight Three',
            'Tonight Four',
            'Tonight Five',
        ]);

        // List entries from the same cache stay basic, with no extra upstream fetch.
        const listResponse = await getNowNext(new NextRequest('http://localhost:3000/api/guide/now-next'));
        const listBody = await listResponse.json() as {
            data: Record<string, { now: object; next: object | null }>;
        };
        expect(listBody.data['3.1'].now).toEqual({
            title: NOW_TITLE,
            start: secondsAt(11),
            stop: secondsAt(13),
        });
        expect(spy.guideCalls).toBe(1);
    });

    it('treats a non-https poster URL as missing', async () => {
        stubUpstreamFetch({ spy: { guideCalls: 0 }, sample: richGuideSample('http://img.example.com/poster.jpg') });

        const response = await GET(new NextRequest(ENDPOINT_URL));
        const body = await response.json() as DetailBody;

        expect(body.data?.now.title).toBe(NOW_TITLE);
        expect(body.data?.now.posterUrl).toBeUndefined();
    });

    it('returns null data for a channel with no guide match', async () => {
        stubUpstreamFetch({ spy: { guideCalls: 0 }, sample: richGuideSample() });

        const response = await GET(
            new NextRequest('http://localhost:3000/api/guide/channel-detail?guideNumber=9.9')
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: null });
    });

    it('returns null data with no-store when the upstream fetch fails', async () => {
        stubUpstreamFetch({ spy: { guideCalls: 0 }, sample: richGuideSample(), mode: 'fail' });

        const response = await GET(new NextRequest(ENDPOINT_URL));

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ data: null });
        expect(response.headers.get('cache-control')).toBe('no-store');
    });

    it('rejects requests without an authenticated session', async () => {
        mockGetSessionImpl.mockResolvedValue(null);
        const spy: UpstreamSpy = { guideCalls: 0 };
        stubUpstreamFetch({ spy, sample: richGuideSample() });

        const response = await GET(new NextRequest(ENDPOINT_URL));

        expect(response.status).toBe(401);
        expect(spy.guideCalls).toBe(0);
        expect(await response.text()).not.toContain(NOW_TITLE);
    });

    it('requires the guideNumber query parameter', async () => {
        stubUpstreamFetch({ spy: { guideCalls: 0 }, sample: richGuideSample() });

        const response = await GET(
            new NextRequest('http://localhost:3000/api/guide/channel-detail')
        );

        expect(response.status).toBe(400);
    });
});
