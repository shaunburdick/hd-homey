package com.hdhomey.app.domain.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for [resolveNowNext] local rollover (SPEC-019 FR-006).
 */
class ProgrammeGuideTest {

    private val firstShow = GuideProgramme(
        title = "First Show",
        startEpochSeconds = 1_700_000_000,
        stopEpochSeconds = 1_700_003_600
    )
    private val secondShow = GuideProgramme(
        title = "Second Show",
        startEpochSeconds = 1_700_003_600,
        stopEpochSeconds = 1_700_007_200
    )
    private val entry = NowNextGuide(now = firstShow, next = secondShow)

    @Test
    fun `before the boundary the current programme is shown with elapsed progress`() {
        // Halfway through First Show: 1800s of 3600s.
        val resolved = resolveNowNext(entry, 1_700_001_800_000)

        assertEquals(firstShow, resolved?.now)
        assertEquals(secondShow, resolved?.next)
        assertEquals(0.5f, resolved?.progress ?: -1f, 0.001f)
    }

    @Test
    fun `at the boundary the former next programme becomes current`() {
        val resolved = resolveNowNext(entry, 1_700_003_600_000)

        assertEquals(secondShow, resolved?.now)
        assertNull(resolved?.next)
        assertEquals(0f, resolved?.progress ?: -1f, 0.001f)
    }

    @Test
    fun `after both programmes end nothing is resolved`() {
        assertNull(resolveNowNext(entry, 1_700_007_200_000))
    }

    @Test
    fun `progress is clamped to the programme window`() {
        assertTrue(progressFraction(firstShow, 1_699_000_000_000) == 0f)
        assertTrue(progressFraction(firstShow, 1_701_000_000_000) == 1f)
    }
}
