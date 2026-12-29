package com.hdhomey.app.api.models

import kotlinx.serialization.Serializable

/**
 * One program in a deferred now/next guide entry (SPEC-019).
 *
 * Backend endpoint: `GET /api/guide/now-next`
 * Response shape: `{ "data": { "<guideNumber>": { "now": {...}, "next": {...}|null } } }`
 *
 * The rich detail fields are present only on the on-now program of a
 * channel-detail entry; list entries omit them.
 *
 * @property title Program title
 * @property start Program start as Unix epoch seconds
 * @property stop Program end as Unix epoch seconds
 * @property episodeNumber Episode number (e.g. "S01E06"), when supplied upstream
 * @property episodeTitle Episode title, when supplied upstream
 * @property synopsis Program synopsis, when supplied upstream
 * @property seriesId Series identifier, when supplied upstream
 * @property genres Genre values from the Guide API `Filter` field
 * @property posterUrl Program poster URL (https only), when supplied upstream
 */
@Serializable
data class GuideProgramDto(
    val title: String,
    val start: Long,
    val stop: Long,
    val episodeNumber: String? = null,
    val episodeTitle: String? = null,
    val synopsis: String? = null,
    val seriesId: String? = null,
    val genres: List<String> = emptyList(),
    val posterUrl: String? = null
)

/**
 * Now/next entry for one channel guide number.
 *
 * @property now Currently airing program
 * @property next Following program, or null when the guide window has none
 */
@Serializable
data class NowNextDto(
    val now: GuideProgramDto,
    val next: GuideProgramDto? = null
)

/**
 * Rich channel-detail entry for one guide number.
 *
 * Backend endpoint: `GET /api/guide/channel-detail?guideNumber=<guideNumber>`
 * Response shape: `{ "data": { "now": {...}, "next": {...}|null, "tonight": [...] } | null }`
 *
 * @property now Currently airing program with rich detail fields when supplied upstream
 * @property next Following program, or null when the guide window has none
 * @property tonight Up to the tonight bound of later programs for this channel, chronological
 */
@Serializable
data class ChannelGuideDetailDto(
    val now: GuideProgramDto,
    val next: GuideProgramDto? = null,
    val tonight: List<GuideProgramDto> = emptyList()
)
