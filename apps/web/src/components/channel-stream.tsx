'use client';

import { useState, useSyncExternalStore } from 'react';
import Logger from '@/lib/logger';
import type { Channel } from '@/lib/database/schema';

/** Duration (ms) to show the "Copied!" feedback before reverting the button label. */
const COPY_FEEDBACK_DURATION_MS = 2000;

interface ChannelStreamProps {
    channel: Channel;
    streamUrl: string;
}

/**
 * Resolves a potentially relative stream URL to an absolute URL suitable for
 * external media players such as VLC. Falls back to the original value on the
 * server or when the URL is already absolute.
 */
function resolveAbsoluteUrl(streamUrl: string): string {
    if (typeof window !== 'undefined' && streamUrl.startsWith('/')) {
        return new URL(streamUrl, window.location.origin).toString();
    }
    return streamUrl;
}

type MobilePlatform = 'android' | 'ios' | 'desktop';

function detectMobilePlatform(userAgent: string): MobilePlatform {
    if (/iphone|ipad|ipod/i.test(userAgent)) {
        return 'ios';
    }
    if (/android/i.test(userAgent)) {
        return 'android';
    }
    return 'desktop';
}

/** The user agent cannot change during a page load, so there is nothing to clean up. */
function noopSubscriptionCleanup(): void {
    // Intentionally empty: no subscription was ever made.
}

function subscribeToMobilePlatform(): () => void {
    return noopSubscriptionCleanup;
}

function getMobilePlatformSnapshot(): MobilePlatform {
    return detectMobilePlatform(window.navigator.userAgent);
}

/** Unknown platform on the server and during hydration, so initial markup always matches. */
function getMobilePlatformServerSnapshot(): null {
    return null;
}

/**
 * Builds an Android intent URL for the stream. No package is pinned, so
 * Chrome presents the system chooser of installed players.
 */
function buildAndroidIntentUrl(absoluteUrl: string): string | null {
    try {
        const parsed = new URL(absoluteUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null;
        }
        const scheme = parsed.protocol.slice(0, -1);
        const withoutHash = absoluteUrl.split('#')[0];
        const afterScheme = withoutHash.slice(withoutHash.indexOf('://') + 3);
        return `intent://${afterScheme}#Intent;type=video/any;scheme=${scheme};end`;
    } catch {
        return null;
    }
}

/**
 * Builds the VLC x-callback URL for the stream. The stream URL must be
 * percent-encoded, or its ?token= parameter would be swallowed as a
 * parameter of the player link itself.
 */
function buildVlcUrl(absoluteUrl: string): string {
    return `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(absoluteUrl)}`;
}

/** Renders a mobile "open in player" link, styled as a primary button, that hands the stream to another app. */
function MobilePlayerLink({ href, label }: { href: string; label: string }) {
    return (
        <div style={{ marginBottom: 'var(--space-4)' }}>
            <a
                href={href}
                style={{
                    display: 'inline-block',
                    backgroundColor: 'var(--color-accent)',
                    color: 'white',
                    padding: 'var(--space-3) var(--space-5)',
                    borderRadius: 'var(--radius-md)',
                    fontWeight: 'var(--font-weight-medium)',
                    textDecoration: 'none',
                }}
            >
                {label}
            </a>
        </div>
    );
}

/** Instruction list for opening the stream in VLC. */
function VlcInstructions() {
    return (
        <div>
            For example, in <a href="https://www.videolan.org/vlc/">VLC</a>:
            <ol>
                <li>Navigate to <em>{'File > Open Network...'}</em></li>
                <li>Paste in the link</li>
                <li>Click Play</li>
            </ol>
        </div>
    );
}

/** Renders the read-only stream link field and its copy-to-clipboard button. */
function CopyLinkSection({ channelLink }: { channelLink: string }) {
    const [isCopied, setIsCopied] = useState(false);

    const handleCopy = async () => {
        try {
            Logger.debug(`Copying ${channelLink} to clipboard...`);
            await navigator.clipboard.writeText(channelLink);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), COPY_FEEDBACK_DURATION_MS);
        } catch (err) {
            Logger.error({ err }, 'Failed to copy to clipboard');
        }
    };

    return (
        <div style={{ marginBottom: 'var(--space-4)' }}>
            <input
                id="channelLink"
                type="text"
                value={channelLink}
                onFocus={(inputEvent) => inputEvent.target.select()}
                readOnly
                style={{
                    width: '100%',
                    fontFamily: 'monospace',
                    fontSize: '0.85em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    marginBottom: 'var(--space-3)',
                }}
            />
            <button
                type="button"
                onClick={handleCopy}
                style={{
                    backgroundColor: isCopied ? 'var(--color-success)' : undefined,
                }}
            >
                {isCopied ? '✓ Copied!' : '📋 Copy to Clipboard'}
            </button>
        </div>
    );
}

export default function ChannelStream({ streamUrl }: ChannelStreamProps) {
    const platform = useSyncExternalStore(
        subscribeToMobilePlatform,
        getMobilePlatformSnapshot,
        getMobilePlatformServerSnapshot
    );

    const channelLink = resolveAbsoluteUrl(streamUrl);
    const androidIntentUrl = platform === 'android' ? buildAndroidIntentUrl(channelLink) : null;

    return (
        <>
            <p>
                Copy this <a href={channelLink}>Link</a> into your favorite media player.
            </p>
            <CopyLinkSection channelLink={channelLink} />

            {platform === 'android' && androidIntentUrl !== null && (
                <MobilePlayerLink href={androidIntentUrl} label="📺 Open in media player" />
            )}
            {platform === 'ios' && (
                <MobilePlayerLink href={buildVlcUrl(channelLink)} label="📺 Open in VLC" />
            )}

            <h3>Playback Instructions</h3>
            <VlcInstructions />
        </>
    );
}
