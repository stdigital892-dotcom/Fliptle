package com.fliptle.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** C2: onboarding resume must pick the first unsatisfied step from LIVE state. */
class OnboardingStepPickerTest {

    private fun pick(usage: Boolean, overlay: Boolean, accessibility: Boolean, battery: Boolean) =
        OnboardingStepPicker.firstUnsatisfiedStep(
            signedIn = true, nameHandled = true,
            usage = usage, overlay = overlay, accessibility = accessibility, battery = battery
        )

    @Test fun allGranted_isDone() {
        assertEquals(OnboardingStep.DONE, pick(usage = true, overlay = true, accessibility = true, battery = true))
    }

    @Test fun firstTwoGranted_opensOnTheThird() {
        assertEquals(
            OnboardingStep.ACCESSIBILITY,
            pick(usage = true, overlay = true, accessibility = false, battery = true)
        )
    }

    @Test fun noneGranted_opensOnTheFirst() {
        assertEquals(OnboardingStep.USAGE, pick(usage = false, overlay = false, accessibility = false, battery = false))
    }

    @Test fun aMiddleOneRevoked_goesBackToIt_evenWithLaterOnesGranted() {
        // Usage granted, Overlay revoked, Accessibility and battery still granted.
        assertEquals(
            OnboardingStep.OVERLAY,
            pick(usage = true, overlay = false, accessibility = true, battery = true)
        )
    }

    @Test fun notSignedIn_opensOnSignIn_regardlessOfPermissions() {
        assertEquals(
            OnboardingStep.SIGN_IN,
            OnboardingStepPicker.firstUnsatisfiedStep(
                signedIn = false, nameHandled = true,
                usage = true, overlay = true, accessibility = true, battery = true
            )
        )
    }

    @Test fun signedInButNameStepNotHandled_opensOnSignIn() {
        assertEquals(
            OnboardingStep.SIGN_IN,
            OnboardingStepPicker.firstUnsatisfiedStep(
                signedIn = true, nameHandled = false,
                usage = true, overlay = true, accessibility = true, battery = true
            )
        )
    }

    // ---- Onboarding resume bug fix: the exact scenarios from the report ----

    @Test fun signedIn_usageMissing_opensOnUsage() {
        assertEquals(
            OnboardingStep.USAGE,
            pick(usage = false, overlay = true, accessibility = true, battery = true)
        )
    }

    @Test fun signedIn_usageGranted_opensOnOverlay() {
        assertEquals(
            OnboardingStep.OVERLAY,
            pick(usage = true, overlay = false, accessibility = true, battery = true)
        )
    }

    @Test fun signedOut_neverOnboarded_opensOnSignIn() {
        assertEquals(
            OnboardingStep.SIGN_IN,
            OnboardingStepPicker.firstUnsatisfiedStep(
                signedIn = false, nameHandled = false,
                usage = false, overlay = false, accessibility = false, battery = false
            )
        )
    }

    // ---- everPastIntro: whether the atmospheric Intro screen must still show ----

    @Test fun neverSignedInNoPermissionsNoSavedStep_stillShowsIntro() {
        assertFalse(
            OnboardingStepPicker.everPastIntro(
                signedIn = false, usage = false, overlay = false, accessibility = false,
                battery = false, savedStepWasPastIntro = false
            )
        )
    }

    @Test fun signedIn_neverShowsIntroAgain() {
        assertTrue(
            OnboardingStepPicker.everPastIntro(
                signedIn = true, usage = false, overlay = false, accessibility = false,
                battery = false, savedStepWasPastIntro = false
            )
        )
    }

    @Test fun anyPermissionAlreadyGranted_neverShowsIntroAgain_evenIfSignedInReadsFalse() {
        // The actual bug: AuthGate.signedIn() can transiently read false right
        // after a process restart, before Firebase Auth restores its
        // persisted session. A granted permission is independent proof this
        // device has been through onboarding before, so Intro must not come
        // back just because that one signal is momentarily wrong.
        assertTrue(
            OnboardingStepPicker.everPastIntro(
                signedIn = false, usage = true, overlay = false, accessibility = false,
                battery = false, savedStepWasPastIntro = false
            )
        )
    }

    /** Process death: the step saved in onSaveInstanceState (restored into
     *  savedStepWasPastIntro) is what proves Intro is behind us even if
     *  every live signal momentarily reads false on the very first recreated
     *  frame, before the permission/auth checks catch up. */
    @Test fun stepRestoredAfterProcessDeath_wasPastIntro_neverShowsIntroAgain() {
        assertTrue(
            OnboardingStepPicker.everPastIntro(
                signedIn = false, usage = false, overlay = false, accessibility = false,
                battery = false, savedStepWasPastIntro = true
            )
        )
    }
}
