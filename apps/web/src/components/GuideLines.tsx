'use client';

import { useEffect, useState } from 'react';
import { BASE_PATH } from '@/lib/client-config';
import {
    MS_PER_SECOND,
    resolveNowNext,
    type GuideProgram,
    type NowNextGuide,
    type ResolvedNowNext,
} from '@/lib/guide/now-next';

/** How often the displayed now/next lines are recomputed locally (FR-006). */
const GUIDE_TICK_INTERVAL_MS = 30_000;

/** Maximum progress-bar value, in percent. */
const PROGRESS_MAX_PERCENT = 100;

let guideMapPromise: Promise<NowNextGuide> | null = null;

/** Drops the cached deferred guide fetch (used by tests). */
export function resetGuideMapCache(): void {
    guideMapPromise = null;
}

/** Fetches the deferred now/next map once per page load; failures resolve to an empty map. */
function loadGuideMap(): Promise<NowNextGuide> {
    if (guideMapPromise !== null) {
        return guideMapPromise;
    }
    guideMapPromise = (async (): Promise<NowNextGuide> => {
        let guide: NowNextGuide = {};
        try {
            const response = await fetch(`${BASE_PATH}/api/guide/now-next`);
            if (response.ok) {
                const body = await response.json() as { data?: NowNextGuide };
                guide = body.data ?? {};
            }
        } catch {
            guide = {};
        }
        if (Object.keys(guide).length === 0) {
            guideMapPromise = null;
        }
        return guide;
    })();
    return guideMapPromise;
}

/** Current time in ms, refreshed on an interval so lines roll over locally. */
export function useNowMs(intervalMs: number = GUIDE_TICK_INTERVAL_MS): number {
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNowMs(Date.now()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
    return nowMs;
}

export function formatGuideTime(epochSeconds: number): string {
    return new Date(epochSeconds * MS_PER_SECOND).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
    });
}

/** Current program title with its start–stop time range. */
function NowProgramLine({ program }: { program: GuideProgram }) {
    return (
        <div
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                gap: 'var(--space-2)',
                minWidth: 0,
            }}
        >
            <span
                style={{
                    color: 'var(--color-text-primary)',
                    fontSize: 'var(--font-size-sm)',
                    fontWeight: 'var(--font-weight-medium)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                }}
            >
                {program.title}
            </span>
            <span
                style={{
                    color: 'var(--color-text-tertiary)',
                    fontSize: 'var(--font-size-xs)',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                }}
            >
                {formatGuideTime(program.start)}–{formatGuideTime(program.stop)}
            </span>
        </div>
    );
}

/** Progress bar through the current program. */
export function ProgramProgress({ program, progress }: { program: GuideProgram; progress: number }) {
    const progressPercent = Math.round(progress * PROGRESS_MAX_PERCENT);
    return (
        <div
            role="progressbar"
            aria-label={`Progress through ${program.title}`}
            aria-valuemin={0}
            aria-valuemax={PROGRESS_MAX_PERCENT}
            aria-valuenow={progressPercent}
            style={{
                height: '4px',
                marginTop: 'var(--space-1)',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--color-bg-tertiary)',
                overflow: 'hidden',
            }}
        >
            <div
                style={{
                    height: '100%',
                    width: `${progressPercent}%`,
                    backgroundColor: 'var(--color-accent)',
                }}
            />
        </div>
    );
}

/** Next program title with its start time. */
function NextProgramLine({ program }: { program: GuideProgram }) {
    return (
        <div
            style={{
                marginTop: 'var(--space-1)',
                color: 'var(--color-text-secondary)',
                fontSize: 'var(--font-size-xs)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
            }}
        >
            Next: {program.title} · {formatGuideTime(program.start)}
        </div>
    );
}

/** Presentational now/next lines for one channel, given the resolved entry. */
export function NowNextLines({ resolved }: { resolved: ResolvedNowNext }) {
    return (
        <div style={{ marginTop: 'var(--space-2)' }}>
            <NowProgramLine program={resolved.now} />
            <ProgramProgress program={resolved.now} progress={resolved.progress} />
            {resolved.next !== null && <NextProgramLine program={resolved.next} />}
        </div>
    );
}

/**
 * Deferred guide lines for one channel guide number (SPEC-019 FR-001/FR-003).
 * Renders nothing until guide data arrives, and nothing when the channel has
 * no guide match or the guide fetch failed — the channel list stays usable.
 */
export function DeferredGuideLines({
    guideNumber,
    className,
}: {
    guideNumber: string;
    className?: string;
}) {
    const [guide, setGuide] = useState<NowNextGuide>({});
    const nowMs = useNowMs();

    useEffect(() => {
        let active = true;
        void loadGuideMap().then((loaded) => {
            if (active) {
                setGuide(loaded);
            }
            return loaded;
        });
        return () => {
            active = false;
        };
    }, []);

    const entry = guide[guideNumber];
    const resolved = entry === undefined ? null : resolveNowNext(entry, nowMs);
    if (resolved === null) {
        return null;
    }
    return (
        <div className={className}>
            <NowNextLines resolved={resolved} />
        </div>
    );
}
