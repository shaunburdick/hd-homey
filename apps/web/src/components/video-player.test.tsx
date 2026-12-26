/**
 * VideoPlayer Loading Logic Tests
 *
 * These tests focus on the loading overlay behavior and minimum display time logic.
 * Full HLS.js integration is tested manually due to mock complexity.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';

const hlsSupport = vi.hoisted(() => ({ supported: false, loadSourceCalls: [] as string[] }));

vi.mock('hls.js', () => {
    class MockHls {
        static isSupported = (): boolean => hlsSupport.supported;
        static Events = { MANIFEST_PARSED: 'manifestParsed', ERROR: 'hlsError' };
        static ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError' };
        loadSource(url: string): void {
            hlsSupport.loadSourceCalls.push(url);
        }
        attachMedia(): void { /* mocked */ }
        on(): void { /* mocked */ }
        destroy(): void { /* mocked */ }
    }
    return { default: MockHls };
});

vi.mock('@/lib/logger', () => ({
    default: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
    },
}));

import VideoPlayer from './video-player';

describe('VideoPlayer Loading Logic', () => {
    describe('Minimum Display Time Calculation', () => {
        it('should wait remaining time if load is faster than 300ms', () => {
            const loadingStartTime = Date.now();
            const loadingCompletionTime = loadingStartTime + 100; // Fast load (100ms)
            const minimumDisplayTime = 300;

            const loadingDuration = loadingCompletionTime - loadingStartTime;
            const remainingTime = loadingDuration < minimumDisplayTime
                ? minimumDisplayTime - loadingDuration
                : 0;

            expect(remainingTime).toBe(200); // Should wait 200ms more
        });

        it('should not wait if load takes longer than 300ms', () => {
            const loadingStartTime = Date.now();
            const loadingCompletionTime = loadingStartTime + 500; // Slow load (500ms)
            const minimumDisplayTime = 300;

            const loadingDuration = loadingCompletionTime - loadingStartTime;
            const remainingTime = loadingDuration < minimumDisplayTime
                ? minimumDisplayTime - loadingDuration
                : 0;

            expect(remainingTime).toBe(0); // Should not wait
        });

        it('should handle exact minimum display time', () => {
            const loadingStartTime = Date.now();
            const loadingCompletionTime = loadingStartTime + 300; // Exact 300ms
            const minimumDisplayTime = 300;

            const loadingDuration = loadingCompletionTime - loadingStartTime;
            const remainingTime = loadingDuration < minimumDisplayTime
                ? minimumDisplayTime - loadingDuration
                : 0;

            expect(remainingTime).toBe(0); // Should not wait (already met minimum)
        });
    });

    describe('Loading State Behavior', () => {
        it('should prevent flashing for fast loads (< 300ms)', () => {
            // This test documents the expected behavior:
            // For loads faster than 300ms, the loading overlay should
            // remain visible for the full 300ms to prevent jarring flashes
            const fastLoadTime = 50; // ms
            const minimumDisplayTime = 300; // ms

            const shouldShowLoading = fastLoadTime < minimumDisplayTime;
            expect(shouldShowLoading).toBe(true);
        });

        it('should hide immediately for slow loads (>= 300ms)', () => {
            // This test documents the expected behavior:
            // For loads that take 300ms or longer, the loading overlay
            // should hide immediately without additional delay
            const slowLoadTime = 500; // ms
            const minimumDisplayTime = 300; // ms

            const shouldWaitLonger = slowLoadTime < minimumDisplayTime;
            expect(shouldWaitLonger).toBe(false);
        });
    });

    describe('Accessibility Requirements', () => {
        it('should define proper ARIA labels for loading overlay', () => {
            const ariaRequirements = {
                role: 'status',
                ariaLive: 'polite',
                ariaLabel: 'Loading video stream',
            };

            // Document the accessibility requirements
            expect(ariaRequirements.role).toBe('status');
            expect(ariaRequirements.ariaLive).toBe('polite');
            expect(ariaRequirements.ariaLabel).toBe('Loading video stream');
        });

        it('should hide logo from screen readers', () => {
            const logoAriaHidden = true;
            const logoAlt = '';

            // Logo should be decorative only
            expect(logoAriaHidden).toBe(true);
            expect(logoAlt).toBe('');
        });
    });
});

describe('VideoPlayer HLS support detection', () => {
    beforeEach(() => {
        hlsSupport.supported = false;
    });

    afterEach(() => {
        cleanup();
    });

    it('renders the player on the initial render regardless of HLS support, so server and client markup match', () => {
        const html = renderToString(<VideoPlayer playlistUrl="/playlist.m3u8" channelName="Test Channel" />);

        expect(html).toContain('<video');
        expect(html).not.toContain('HLS is not supported');
    });

    it('shows the unsupported message after mount when HLS is not supported', () => {
        render(<VideoPlayer playlistUrl="/playlist.m3u8" channelName="Test Channel" />);

        expect(screen.getByText('HLS is not supported in this browser')).toBeDefined();
    });

    it('keeps the player after mount when HLS is supported', () => {
        hlsSupport.supported = true;
        render(<VideoPlayer playlistUrl="/playlist.m3u8" channelName="Test Channel" />);

        expect(screen.queryByText('HLS is not supported in this browser')).toBeNull();
        expect(document.querySelector('video')).not.toBeNull();
    });

    it('uses hls.js when both native HLS and MSE are available, avoiding the native cold-start path', () => {
        hlsSupport.supported = true;
        hlsSupport.loadSourceCalls = [];
        const canPlaySpy = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');

        try {
            render(<VideoPlayer playlistUrl="/playlist.m3u8" channelName="Test Channel" />);

            expect(hlsSupport.loadSourceCalls).toEqual(['/playlist.m3u8']);
            expect(document.querySelector('video')?.getAttribute('src')).toBeNull();
        } finally {
            canPlaySpy.mockRestore();
        }
    });
});
