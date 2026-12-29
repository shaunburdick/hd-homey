package com.hdhomey.app.domain.model

/**
 * Domain types for the deferred now/next programme guide (SPEC-019).
 *
 * Times are Unix epoch seconds, matching the backend's
 * `GET /api/guide/now-next` payload.
 */

/** One programme in a now/next entry. */
data class GuideProgramme(
    val title: String,
    val startEpochSeconds: Long,
    val stopEpochSeconds: Long
)

/** Current and next programme for one channel guide number. */
data class NowNextGuide(
    val now: GuideProgramme,
    val next: GuideProgramme? = null
)

/** The entry as it should be displayed at a given moment, after local rollover. */
data class ResolvedNowNext(
    val now: GuideProgramme,
    val next: GuideProgramme?,
    /** Fraction (0..1) of the current programme that has elapsed. */
    val progress: Float
)

/** Fraction of a programme elapsed at [nowMs], clamped to 0..1. */
fun progressFraction(programme: GuideProgramme, nowMs: Long): Float {
    val startMs = programme.startEpochSeconds * 1000
    val stopMs = programme.stopEpochSeconds * 1000
    if (stopMs <= startMs) return 1f
    return ((nowMs - startMs).toFloat() / (stopMs - startMs).toFloat()).coerceIn(0f, 1f)
}

/**
 * Resolves the entry as displayed at [nowMs] without a new request: once the
 * current programme ends, the former next programme becomes current.
 * Returns null once both supplied programmes have ended.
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
