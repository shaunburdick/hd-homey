import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DeferredGuideLines, resetGuideMapCache } from './GuideLines';
import { ChannelSection } from './ChannelSection';
import type { ChannelWithPreference } from '@/lib/database/schema';

vi.mock('next/navigation', () => ({
    useRouter: () => ({
        push: vi.fn(),
        replace: vi.fn(),
        refresh: vi.fn(),
    }),
}));

vi.mock('@/lib/actions/channel-preferences', () => ({
    toggleFavoriteAction: vi.fn(() => Promise.resolve({ success: true })),
    toggleHiddenAction: vi.fn(() => Promise.resolve({ success: true })),
}));

const FIRST_SHOW_TITLE = 'First Show';
const SECOND_SHOW_TITLE = 'Second Show';

const mockChannel: ChannelWithPreference = {
    id: 1,
    guideNumber: '2.1',
    guideName: 'NBC HD',
    url: 'http://tuner/channel/1',
    hd: 1,
    videoCodec: 'h264',
    audioCodec: 'aac',
    fk_tuner: 1,
    isFavorite: false,
    isHidden: false,
};

describe('DeferredGuideLines', () => {
    beforeEach(() => {
        resetGuideMapCache();
        vi.clearAllMocks();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        vi.unstubAllGlobals();
        resetGuideMapCache();
    });

    it('leaves the channel list usable with no guide lines when the guide fetch fails', async () => {
        const failingFetch = vi.fn(() => Promise.reject(new Error('guide endpoint down')));
        vi.stubGlobal('fetch', failingFetch);

        render(
            <ChannelSection title="Channels" channels={[mockChannel]} tunerId={1} />
        );

        expect(screen.getByText('NBC HD')).toBeDefined();
        const watchLink = screen.getByRole('link', { name: /NBC HD/i });
        expect(watchLink.getAttribute('href')).toBe('/tuners/1/channel/1');
        expect(screen.getByLabelText(/Add to favorites: NBC HD/i)).toBeDefined();

        await vi.waitFor(() => {
            expect(failingFetch).toHaveBeenCalled();
        });
        expect(screen.queryByRole('progressbar')).toBeNull();
    });

    it('shows the current programme and rolls over to the former next programme at the boundary', async () => {
        const baseSeconds = Math.floor(Date.parse('2026-01-01T12:00:00Z') / 1000);
        const entry = {
            now: {
                title: FIRST_SHOW_TITLE,
                start: baseSeconds - 600,
                stop: baseSeconds + 60,
            },
            next: {
                title: SECOND_SHOW_TITLE,
                start: baseSeconds + 60,
                stop: baseSeconds + 3660,
            },
        };
        vi.stubGlobal(
            'fetch',
            vi.fn(() => Promise.resolve(Response.json({ data: { '2.1': entry } })))
        );
        vi.useFakeTimers();
        vi.setSystemTime(new Date(baseSeconds * 1000));

        render(<DeferredGuideLines guideNumber="2.1" />);
        await vi.advanceTimersByTimeAsync(0);

        expect(screen.getByText(FIRST_SHOW_TITLE)).toBeDefined();
        expect(screen.getByText(/Next: Second Show/)).toBeDefined();
        expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe(
            `Progress through ${FIRST_SHOW_TITLE}`
        );

        await vi.advanceTimersByTimeAsync(61_000);

        expect(screen.queryByText(FIRST_SHOW_TITLE)).toBeNull();
        expect(screen.getByText(SECOND_SHOW_TITLE)).toBeDefined();
        expect(screen.queryByText(/Next:/)).toBeNull();
        expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe(
            `Progress through ${SECOND_SHOW_TITLE}`
        );
    });

    it('renders nothing for a channel with no guide match', async () => {
        const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: { '9.9': {
            now: { title: 'Other Show', start: 1, stop: 9999999999 },
            next: null,
        } } })));
        vi.stubGlobal('fetch', fetchMock);

        const { container } = render(<DeferredGuideLines guideNumber="2.1" />);
        await vi.waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });

        expect(container.firstChild).toBeNull();
        expect(screen.queryByText('Other Show')).toBeNull();
    });
});
