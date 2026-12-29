import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DeferredChannelGuidePanel } from './ChannelGuidePanel';

const NOW_TITLE = 'Evening News';
const LATE_SHOW_TITLE = 'Late Show';
const SYNOPSIS = 'The day in review.';
const POSTER_URL = 'https://img.hdhomerun.com/programs/poster.jpg';
const PLACEHOLDER_TEST_ID = 'program-poster-placeholder';

function detailFixture(posterUrl: string | null) {
    const nowSeconds = Math.floor(Date.now() / 1000);
    return {
        now: {
            title: NOW_TITLE,
            start: nowSeconds - 600,
            stop: nowSeconds + 1800,
            episodeNumber: 'S01E06',
            episodeTitle: 'Headlines',
            synopsis: SYNOPSIS,
            genres: ['Drama', 'News'],
            ...(posterUrl === null ? {} : { posterUrl }),
        },
        next: {
            title: LATE_SHOW_TITLE,
            start: nowSeconds + 1800,
            stop: nowSeconds + 5400,
        },
        tonight: [
            {
                title: LATE_SHOW_TITLE,
                start: nowSeconds + 1800,
                stop: nowSeconds + 5400,
            },
        ],
    };
}

function stubDetailFetch(detail: ReturnType<typeof detailFixture> | null): void {
    vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(Response.json({ data: detail })))
    );
}

describe('DeferredChannelGuidePanel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('shows the rich on-now detail and poster when the poster loads', async () => {
        stubDetailFetch(detailFixture(POSTER_URL));

        render(<DeferredChannelGuidePanel guideNumber="3.1" />);

        await waitFor(() => {
            expect(screen.getByText('On now')).toBeDefined();
        });
        expect(screen.getByText(NOW_TITLE)).toBeDefined();
        expect(screen.getByText('S01E06 · Headlines')).toBeDefined();
        expect(screen.getByText(SYNOPSIS)).toBeDefined();
        expect(screen.getByText('Drama, News')).toBeDefined();
        expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe(
            `Progress through ${NOW_TITLE}`
        );
        expect(screen.getByText(/Up next tonight/)).toBeDefined();
        expect(screen.getByText(LATE_SHOW_TITLE)).toBeDefined();

        const poster = screen.getByRole('img', { name: `Poster for ${NOW_TITLE}` });
        expect(poster.getAttribute('src')).toBe(POSTER_URL);
    });

    it('shows the title placeholder instead of an image when no poster URL was supplied', async () => {
        stubDetailFetch(detailFixture(null));

        const { container } = render(<DeferredChannelGuidePanel guideNumber="3.1" />);

        await waitFor(() => {
            expect(screen.getByTestId(PLACEHOLDER_TEST_ID)).toBeDefined();
        });
        expect(screen.getByTestId(PLACEHOLDER_TEST_ID).textContent).toContain(NOW_TITLE);
        expect(container.querySelector('img')).toBeNull();
        expect(screen.getByText(SYNOPSIS)).toBeDefined();
    });

    it('replaces the poster with the placeholder when the image fails to load', async () => {
        stubDetailFetch(detailFixture(POSTER_URL));

        const { container } = render(<DeferredChannelGuidePanel guideNumber="3.1" />);

        const poster = await screen.findByRole('img', { name: `Poster for ${NOW_TITLE}` });
        fireEvent.error(poster);

        await waitFor(() => {
            expect(screen.getByTestId(PLACEHOLDER_TEST_ID)).toBeDefined();
        });
        expect(screen.getByTestId(PLACEHOLDER_TEST_ID).textContent).toContain(NOW_TITLE);
        expect(container.querySelector('img')).toBeNull();
    });

    it('renders nothing when the channel has no guide match', async () => {
        const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: null })));
        vi.stubGlobal('fetch', fetchMock);

        const { container } = render(<DeferredChannelGuidePanel guideNumber="9.9" />);

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });
        expect(container.firstChild).toBeNull();
    });

    it('renders nothing when the guide fetch fails', async () => {
        const fetchMock = vi.fn(() => Promise.reject(new Error('guide endpoint down')));
        vi.stubGlobal('fetch', fetchMock);

        const { container } = render(<DeferredChannelGuidePanel guideNumber="3.1" />);

        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });
        expect(container.firstChild).toBeNull();
        expect(screen.queryByText('On now')).toBeNull();
    });
});
