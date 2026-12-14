package com.fliptle.app

/**
 * Which onboarding step to open on, given the LIVE state of every requirement —
 * never a saved step number. Pure (no Context), so it is unit tested directly;
 * [OnboardingActivity] supplies the live Permissions/AuthStore reads.
 *
 * Order: sign-in, the (optional) name step, Usage access, Overlay,
 * Accessibility, battery exemption. The first one not satisfied wins; if
 * everything is satisfied, [OnboardingStep.DONE].
 */
enum class OnboardingStep { SIGN_IN, USAGE, OVERLAY, ACCESSIBILITY, BATTERY, DONE }

object OnboardingStepPicker {

    /**
     * True once the atmospheric Intro screen no longer needs to be shown:
     * signed in, OR any single enforcement permission already granted (this
     * covers [signedIn] being transiently false right after a process
     * restart, before Firebase Auth has restored its persisted session -- a
     * granted permission is independent proof this device has been through
     * onboarding before), OR a step saved from before an Activity recreation
     * was already past Intro.
     */
    fun everPastIntro(
        signedIn: Boolean,
        usage: Boolean,
        overlay: Boolean,
        accessibility: Boolean,
        battery: Boolean,
        savedStepWasPastIntro: Boolean
    ): Boolean = signedIn || usage || overlay || accessibility || battery || savedStepWasPastIntro

    fun firstUnsatisfiedStep(
        signedIn: Boolean,
        nameHandled: Boolean,
        usage: Boolean,
        overlay: Boolean,
        accessibility: Boolean,
        battery: Boolean
    ): OnboardingStep = when {
        !signedIn -> OnboardingStep.SIGN_IN
        !nameHandled -> OnboardingStep.SIGN_IN
        !usage -> OnboardingStep.USAGE
        !overlay -> OnboardingStep.OVERLAY
        !accessibility -> OnboardingStep.ACCESSIBILITY
        !battery -> OnboardingStep.BATTERY
        else -> OnboardingStep.DONE
    }
}
