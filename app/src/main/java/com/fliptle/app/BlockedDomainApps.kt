package com.fliptle.app

import android.content.Context
import com.fliptle.app.accessibility.SurfaceBlocklist
import com.fliptle.app.accessibility.SurfaceDetector

/**
 * In-memory cache of [DomainAppResolver.resolveApps] for the user's current
 * domain list, so BlockingService's 1-second enforce() loop never touches
 * PackageManager itself. Recomputed -- not read live -- whenever the domain
 * list changes ([DomainBlocklist]'s mutators), whenever the Shorts/Reels
 * surface toggles change ([FreezeDraftStore.applyToLive], [CloudState]'s
 * restore), on process/service start, and whenever an app is installed,
 * updated or removed ([PackageInstallReceiver]).
 */
object BlockedDomainApps {

    @Volatile private var cached: Set<String> = emptySet()

    fun current(): Set<String> = cached

    fun recompute(context: Context) {
        val domains = DomainBlocklist(context).userDomains()
        val resolved = if (domains.isEmpty()) emptySet() else DomainAppResolver.resolveApps(context, domains)
        val surfaces = SurfaceBlocklist(context)
        cached = applySurfaceExclusions(
            resolved = resolved,
            reelsOn = surfaces.reels,
            shortsOn = surfaces.shorts,
            explicitlyBlockedApps = BlockedAppsStore(context).get()
        )
    }

    /**
     * YouTube/Instagram stay in the domain-derived app-block set only while
     * their own surface toggle (Shorts/Reels) is OFF. When the toggle is on,
     * the Shorts/Reels player itself is already blocked by
     * SurfaceDetector/SurfaceBlocklist, so also whole-app blocking the app
     * here would make that toggle pointless -- the rest of the app (feed,
     * DMs, etc.) stays usable, exactly as the toggle promises. Domain/URL
     * blocking in a browser is untouched either way; this only concerns the
     * native app.
     *
     * A package the user separately added to their own app list
     * ([explicitlyBlockedApps]) is NEVER excluded here -- that's a
     * deliberate whole-app choice the domain-derived path doesn't get to
     * override. (In practice [BlockedAppsStore] itself already filters
     * Instagram/YouTube out of that list, so this is a defense-in-depth
     * check, not something that currently fires.)
     *
     * Pure -- directly unit-tested.
     */
    fun applySurfaceExclusions(
        resolved: Set<String>,
        reelsOn: Boolean,
        shortsOn: Boolean,
        explicitlyBlockedApps: Set<String>
    ): Set<String> {
        val toExclude = HashSet<String>()
        if (shortsOn) toExclude.add(SurfaceDetector.YT_PKG)
        if (reelsOn) toExclude.add(SurfaceDetector.IG_PKG)
        toExclude.removeAll(explicitlyBlockedApps)
        return resolved - toExclude
    }
}
