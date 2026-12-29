package com.hdhomey.app.domain.model

/**
 * Domain types for the deferred now/next program guide (SPEC-019).
 *
 * Times are Unix epoch seconds, matching the backend's
 * `GET /api/guide/now-next` payload.
 */

/**
 * One program in a now/next entry.
 *
 * The rich detail fields are populated only on the on-now program of a
 * channel-detail entry (SPEC-019); list entries leave them at their defaults.
 */
data class GuideProgram(
    val title: String,
    val startEpochSeconds: Long,
    val stopEpochSeconds: Long,
    val episodeNumber: String? = null,
    val episodeTitle: String? = null,
    val synopsis: String? = null,
    val seriesId: String? = null,
    /** Genre values from the Guide API `Filter` field. */
    val genres: List<String> = emptyList(),
    /** Program poster URL (https only); the player sheet is text-first and does not use it. */
    val posterUrl: String? = null
)

/** Current and next program for one channel guide number. */
data class NowNextGuide(
    val now: GuideProgram,
    val next: GuideProgram? = null
)

/**
 * Rich channel-detail entry for one guide number (SPEC-019 channel-detail slice).
 *
 * @property now Currently airing program with rich detail fields when supplied upstream
 * @property next Following program, or null when the guide window has none
 * @property tonight Up to the tonight bound of later programs for this channel, chronological
 */
data class ChannelGuideDetail(
    val now: GuideProgram,
    val next: GuideProgram? = null,
    val tonight: List<GuideProgram> = emptyList()
)

/** The entry as it should be displayed at a given moment, after local rollover. */
data class ResolvedNowNext(
    val now: GuideProgram,
    val next: GuideProgram?,
    /** Fraction (0..1) of the current program that has elapsed. */
    val progress: Float
)

/** Fraction of a program elapsed at [nowMs], clamped to 0..1. */
fun progressFraction(program: GuideProgram, nowMs: Long): Float {
    val startMs = program.startEpochSeconds * 1000
    val stopMs = program.stopEpochSeconds * 1000
    if (stopMs <= startMs) return 1f
    return ((nowMs - startMs).toFloat() / (stopMs - startMs).toFloat()).coerceIn(0f, 1f)
}

/**
 * Resolves the entry as displayed at [nowMs] without a new request: once the
 * current program ends, the former next program becomes current.
 * Returns null once both supplied programs have ended.
 */
fun resolveNowNext(entry: NowNextGuide, nowMs: Long): ResolvedNowNext? {
    if (nowMs < entry.now.stopEpochSeconds * 1000) {
        return ResolvedNowNext(
            now = entry.now,
            next = entry.next,
            progress = progressFraction(entry.now, nowMs)
        )
    }
    val next = entry.next ?: return null
    if (nowMs < next.stopEpochSeconds * 1000) {
        return ResolvedNowNext(
            now = next,
            next = null,
            progress = progressFraction(next, nowMs)
        )
    }
    return null
}
