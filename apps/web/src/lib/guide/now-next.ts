/**
 * Shared now/next programme types and rollover logic (SPEC-019).
 *
 * Times are Unix epoch seconds, as returned by the SiliconDust Guide API.
 * This module is importable from both server and client code.
 */

/** Milliseconds in one second, for epoch-second conversions. */
export const MS_PER_SECOND = 1000;

/** One programme in a now/next entry. */
export interface GuideProgramme {
    title: string;
    /** Unix epoch seconds when the programme starts. */
    start: number;
    /** Unix epoch seconds when the programme ends. */
    stop: number;
}

/** Current and next programme for one channel guide number. */
export interface NowNextEntry {
    now: GuideProgramme;
    next: GuideProgramme | null;
}

/** Now/next entries keyed by guide number (e.g. "3.1"). */
export type NowNextGuide = Record<string, NowNextEntry>;

/** The entry as it should be displayed at a given moment, after local rollover. */
export interface ResolvedNowNext {
    now: GuideProgramme;
    next: GuideProgramme | null;
    /** Fraction (0..1) of the current programme that has elapsed. */
    progress: number;
}

/** Fraction of a programme elapsed at `nowMs`, clamped to 0..1. */
export function progressFraction(programme: GuideProgramme, nowMs: number): number {
    const startMs = programme.start * MS_PER_SECOND;
    const stopMs = programme.stop * MS_PER_SECOND;
    if (stopMs <= startMs) {
        return 1;
    }
    const fraction = (nowMs - startMs) / (stopMs - startMs);
    return Math.min(1, Math.max(0, fraction));
}

/**
 * Resolves the entry as displayed at `nowMs` without a new request: once the
 * current programme ends, the former next programme becomes current.
 * Returns null once both supplied programmes have ended.
 */
export function resolveNowNext(entry: NowNextEntry, nowMs: number): ResolvedNowNext | null {
    if (nowMs < entry.now.stop * MS_PER_SECOND) {
        return {
            now: entry.now,
            next: entry.next,
            progress: progressFraction(entry.now, nowMs),
        };
    }
    if (entry.next !== null && nowMs < entry.next.stop * MS_PER_SECOND) {
        return {
            now: entry.next,
            next: null,
            progress: progressFraction(entry.next, nowMs),
        };
    }
    return null;
}
