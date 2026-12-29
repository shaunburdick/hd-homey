package com.hdhomey.app.api.models

import kotlinx.serialization.Serializable

/**
 * One programme in a deferred now/next guide entry (SPEC-019).
 *
 * Backend endpoint: `GET /api/guide/now-next`
 * Response shape: `{ "data": { "<guideNumber>": { "now": {...}, "next": {...}|null } } }`
 *
 * @property title Programme title
 * @property start Programme start as Unix epoch seconds
 * @property stop Programme end as Unix epoch seconds
 */
@Serializable
data class GuideProgrammeDto(
    val title: String,
    val start: Long,
    val stop: Long
)

/**
 * Now/next entry for one channel guide number.
 *
 * @property now Currently airing programme
 * @property next Following programme, or null when the guide window has none
 */
@Serializable
data class NowNextDto(
    val now: GuideProgrammeDto,
    val next: GuideProgrammeDto? = null
)
