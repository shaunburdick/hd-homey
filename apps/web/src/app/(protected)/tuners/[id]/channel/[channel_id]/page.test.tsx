import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { setupTestDatabase } from '@/test-utils/setup-test-db';
import type { DB } from '@/lib/database/db';
import { channels } from '@/lib/database/schema';

let testDb: DB;

vi.mock('@/lib/database/db', () => ({
    getDb: vi.fn(() => Promise.resolve(testDb)),
    connection: vi.fn(() => ({})),
}));

const { refreshDb } = setupTestDatabase();

const NOW_TITLE = 'Evening News';

function stubGuideFetch(detail: object | null) {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
        const url = input instanceof URL ? input.href : String(input);
        if (url.includes('/api/guide/channel-detail')) {
            return Promise.resolve(Response.json({ data: detail }));
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

function richDetailFixture() {
    const nowSeconds = Math.floor(Date.now() / 1000);
    return {
        now: {
            title: NOW_TITLE,
            start: nowSeconds - 600,
            stop: nowSeconds + 1800,
            episodeNumber: 'S01E06',
            episodeTitle: 'Headlines',
            synopsis: 'The day in review.',
            genres: ['Drama'],
        },
        next: {
            title: 'Late Show',
            start: nowSeconds + 1800,
            stop: nowSeconds + 5400,
        },
        tonight: [
            {
                title: 'Late Show',
                start: nowSeconds + 1800,
                stop: nowSeconds + 5400,
            },
        ],
    };
}

async function renderPage() {
    const [seededChannel] = testDb.select().from(channels).all();
    const pageModule = await import('./page');
    const Page = pageModule.default;
    render(await Page({
        params: Promise.resolve({
            id: String(seededChannel.fk_tuner),
            channel_id: String(seededChannel.id),
        }),
    }));
    return seededChannel;
}

describe('channel detail page guide panel', () => {
    beforeEach(async () => {
        testDb = await refreshDb({ seed: true });
        vi.clearAllMocks();
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('shows the guide panel above the unchanged cards when guide data arrives', async () => {
        stubGuideFetch(richDetailFixture());
        await renderPage();

        await waitFor(() => {
            expect(screen.getByText('On now')).toBeDefined();
        });
        expect(screen.getAllByText(NOW_TITLE).length).toBeGreaterThan(0);
        expect(screen.getByText('S01E06 · Headlines')).toBeDefined();
        expect(screen.getByText('The day in review.')).toBeDefined();
        expect(screen.getByText('Drama')).toBeDefined();
        expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe(
            `Progress through ${NOW_TITLE}`
        );

        const channelInfo = screen.getByRole('heading', { name: 'Channel Information' });
        expect(screen.getByRole('heading', { name: 'Stream URL' })).toBeDefined();
        const onNow = screen.getByRole('heading', { name: 'On now' });
        expect(onNow.compareDocumentPosition(channelInfo)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('shows no panel and keeps the existing cards when there is no guide match', async () => {
        const fetchMock = stubGuideFetch(null);
        await renderPage();

        expect(screen.getByRole('heading', { name: 'Channel Information' })).toBeDefined();
        expect(screen.getByRole('heading', { name: 'Stream URL' })).toBeDefined();
        expect(screen.queryByText('On now')).toBeNull();
        expect(screen.queryByText(NOW_TITLE)).toBeNull();

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });
        expect(screen.queryByText('On now')).toBeNull();
    });
});
