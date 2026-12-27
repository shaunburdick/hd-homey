/**
 * ChannelStream Component Tests
 *
 * Tests for the mobile "open in player" affordances shown next to the
 * copy-to-clipboard flow on the channel page.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/logger', () => ({
    default: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
    },
}));

import ChannelStream from './channel-stream';
import type { Channel } from '@/lib/database/schema';

const STREAM_PATH = '/tuners/1/channel/2/stream';
const STREAM_TOKEN = 'test-token-123';
const STREAM_URL = `${STREAM_PATH}?token=${STREAM_TOKEN}`;
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';
const COPY_BUTTON_NAME = /copy to clipboard/i;
const OPEN_IN_PLAYER_NAME = /open in media player/i;
const OPEN_IN_VLC_NAME = /open in vlc/i;

const mockChannel: Channel = {
    id: 2,
    fk_tuner: 1,
    guideNumber: '2.1',
    guideName: 'Test Channel',
    videoCodec: 'h264',
    audioCodec: 'aac',
    hd: 1,
    url: 'http://tuner/channel/2',
    is_active: true,
    created_at: new Date(),
    modified_at: new Date(),
    deleted_at: null,
};

function setUserAgent(userAgent: string): void {
    Object.defineProperty(window.navigator, 'userAgent', {
        value: userAgent,
        configurable: true,
    });
}

function absoluteStreamUrl(): string {
    return `${window.location.origin}${STREAM_URL}`;
}

describe('ChannelStream', () => {
    const originalUserAgent = window.navigator.userAgent;

    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        cleanup();
        setUserAgent(originalUserAgent);
        vi.restoreAllMocks();
    });

    it('offers an intent link to the system chooser on Android', () => {
        setUserAgent(ANDROID_UA);

        render(<ChannelStream channel={mockChannel} streamUrl={STREAM_URL} />);

        const link = screen.getByRole('link', { name: OPEN_IN_PLAYER_NAME });
        const href = link.getAttribute('href');
        const scheme = window.location.origin.split(':')[0];

        expect(href).not.toBeNull();
        expect(href?.startsWith('intent://')).toBe(true);
        expect(href).toContain(`${STREAM_PATH}?token=${STREAM_TOKEN}`);
        expect(href).toContain(`#Intent;type=video/any;scheme=${scheme};end`);
        expect(screen.queryByRole('link', { name: OPEN_IN_VLC_NAME })).toBeNull();
    });

    it('offers an Open in VLC link with an encoded stream URL on iPhone', () => {
        setUserAgent(IPHONE_UA);

        render(<ChannelStream channel={mockChannel} streamUrl={STREAM_URL} />);

        const link = screen.getByRole('link', { name: OPEN_IN_VLC_NAME });
        const expectedHref = `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(absoluteStreamUrl())}`;

        expect(link.getAttribute('href')).toBe(expectedHref);
        expect(screen.queryByRole('link', { name: OPEN_IN_PLAYER_NAME })).toBeNull();
    });

    it('shows neither mobile affordance on desktop', () => {
        setUserAgent(DESKTOP_UA);

        render(<ChannelStream channel={mockChannel} streamUrl={STREAM_URL} />);

        expect(screen.queryByRole('link', { name: OPEN_IN_PLAYER_NAME })).toBeNull();
        expect(screen.queryByRole('link', { name: OPEN_IN_VLC_NAME })).toBeNull();
        expect(screen.getByRole('button', { name: COPY_BUTTON_NAME })).toBeDefined();
        expect(screen.getByText(/playback instructions/i)).toBeDefined();
    });

    it('copies the absolute stream URL to the clipboard', async () => {
        setUserAgent(DESKTOP_UA);
        const writeText = vi.fn((): Promise<void> => Promise.resolve());
        Object.defineProperty(window.navigator, 'clipboard', {
            value: { writeText },
            configurable: true,
        });

        render(<ChannelStream channel={mockChannel} streamUrl={STREAM_URL} />);

        fireEvent.click(screen.getByRole('button', { name: COPY_BUTTON_NAME }));

        expect(writeText).toHaveBeenCalledWith(absoluteStreamUrl());
        expect(await screen.findByText(/copied/i)).toBeDefined();
    });
});
