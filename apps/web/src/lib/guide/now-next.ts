/**
 * Shared now/next program types and rollover logic (SPEC-019).
 *
 * Times are Unix epoch seconds, as returned by the SiliconDust Guide API.
 * This module is importable from both server and client code.
 */

/** Milliseconds in one second, for epoch-second conversions. */
export const MS_PER_SECOND = 1000;

/** One program in a now/next entry. */
export interface GuideProgram {
    title: string;
    /** Unix epoch seconds when the program starts. */
    start: number;
    /** Unix epoch seconds when the program ends. */
    stop: number;
}

/** Current and next program for one channel guide number. */
export interface NowNextEntry {
    now: GuideProgram;
    next: GuideProgram | null;
}

/** Now/next entries keyed by guide number (e.g. "3.1"). */
export type NowNextGuide = Record<string, NowNextEntry>;

/**
 * Rich detail for the currently airing program (SPEC-019 channel-detail slice).
 * Optional fields are present only when supplied upstream.
 */
export interface ProgramDetail extends GuideProgram {
    episodeNumber?: string;
    episodeTitle?: string;
    synopsis?: string;
    seriesId?: string;
    /** Genre values from the Guide API `Filter` field. */
    genres?: string[];
    /** Program poster URL; https only, absent when upstream supplied none usable. */
    posterUrl?: string;
}

/** Channel-detail guide data for one guide number (SPEC-019 FR-005). */
export interface ChannelGuideDetail {
    now: ProgramDetail;
    next: GuideProgram | null;
    /** Up to the tonight bound of later programs for this channel, chronological. */
    tonight: GuideProgram[];
}

/** The entry as it should be displayed at a given moment, after local rollover. */
export interface ResolvedNowNext {
    now: GuideProgram;
    next: GuideProgram | null;
    /** Fraction (0..1) of the current program that has elapsed. */
    progress: number;
}

/** Fraction of a program elapsed at `nowMs`, clamped to 0..1. */
export function progressFraction(program: GuideProgram, nowMs: number): number {
    const startMs = program.start * MS_PER_SECOND;
    const stopMs = program.stop * MS_PER_SECOND;
    if (stopMs <= startMs) {
        return 1;
    }
    const fraction = (nowMs - startMs) / (stopMs - startMs);
    return Math.min(1, Math.max(0, fraction));
}

/**
 * Resolves the entry as displayed at `nowMs` without a new request: once the
 * current program ends, the former next program becomes current.
 * Returns null once both supplied programs have ended.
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
