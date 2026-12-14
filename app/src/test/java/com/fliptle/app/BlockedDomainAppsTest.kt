package com.fliptle.app

import com.fliptle.app.accessibility.SurfaceDetector
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The domain-vs-surface exclusion: blocking youtube.com/instagram.com as a
 * domain must not also whole-app block YouTube/Instagram when the matching
 * Shorts/Reels toggle is on -- that's what the toggle is for. URL/domain
 * blocking in a browser is a separate path, untouched by this.
 */
class BlockedDomainAppsTest {

    private val resolvedBoth = setOf(SurfaceDetector.YT_PKG, SurfaceDetector.IG_PKG, "com.myntra.android")

    @Test fun shortsOn_youTubeAppExcluded() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = false, shortsOn = true, explicitlyBlockedApps = emptySet()
        )
        assertFalse(result.contains(SurfaceDetector.YT_PKG))
        // Unrelated resolved apps and Instagram (reels off) are unaffected.
        assertTrue(result.contains(SurfaceDetector.IG_PKG))
        assertTrue(result.contains("com.myntra.android"))
    }

    @Test fun shortsOff_youTubeAppStaysBlocked() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = false, shortsOn = false, explicitlyBlockedApps = emptySet()
        )
        assertTrue(result.contains(SurfaceDetector.YT_PKG))
    }

    @Test fun reelsOn_instagramAppExcluded() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = true, shortsOn = false, explicitlyBlockedApps = emptySet()
        )
        assertFalse(result.contains(SurfaceDetector.IG_PKG))
        assertTrue(result.contains(SurfaceDetector.YT_PKG))
    }

    @Test fun reelsOff_instagramAppStaysBlocked() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = false, shortsOn = false, explicitlyBlockedApps = emptySet()
        )
        assertTrue(result.contains(SurfaceDetector.IG_PKG))
    }

    @Test fun bothTogglesOn_bothAppsExcluded() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = true, shortsOn = true, explicitlyBlockedApps = emptySet()
        )
        assertFalse(result.contains(SurfaceDetector.YT_PKG))
        assertFalse(result.contains(SurfaceDetector.IG_PKG))
        assertTrue(result.contains("com.myntra.android"))
    }

    /** Requirement 3: a package the user separately put in their own blocked
     *  apps list stays fully blocked -- the exclusion only ever applies to
     *  apps that got into the set purely through a domain. */
    @Test fun packageAlsoInUsersAppList_staysBlocked_evenWithItsToggleOn() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth,
            reelsOn = true,
            shortsOn = true,
            explicitlyBlockedApps = setOf(SurfaceDetector.YT_PKG)
        )
        assertTrue(result.contains(SurfaceDetector.YT_PKG)) // explicit list wins
        assertFalse(result.contains(SurfaceDetector.IG_PKG)) // still excluded, not in that list
    }

    @Test fun neitherToggleOn_nothingExcluded() {
        val result = BlockedDomainApps.applySurfaceExclusions(
            resolved = resolvedBoth, reelsOn = false, shortsOn = false, explicitlyBlockedApps = emptySet()
        )
        assertTrue(result.contains(SurfaceDetector.YT_PKG))
        assertTrue(result.contains(SurfaceDetector.IG_PKG))
        assertTrue(result.contains("com.myntra.android"))
    }
}
