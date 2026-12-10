"use client";

/**
 * Feedback in the spirit of iOS's feedback generators:
 * - `selection`: the picked option changed (tabs, segments, toggles, menu items).
 * - `light`: a button, key, or tile was tapped.
 * - `success`, `warning`, `error`: outcome feedback for actions (Android Vibration API).
 */
export type HapticKind =
  "selection" | "light" | "success" | "warning" | "error";

/** Vibration API patterns in milliseconds (short pulses stay >= 10ms for real phone motors). */
export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  selection: 10,
  light: 15,
  success: [15, 60, 25],
  warning: [25, 80, 25],
  error: [25, 40, 25, 40, 25],
};

const TOUCH_QUERY = "(pointer: coarse)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Returns true when the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY).matches);
}

/**
 * Detects Safari on iOS/iPadOS where `<input type="checkbox" switch>` plays
 * a native system tick on real finger taps (iOS 17.4+, required on iOS 26.5+ / 27).
 */
export function isIosSwitchHapticsSupported(): boolean {
  return (
    typeof HTMLInputElement !== "undefined" &&
    typeof navigator !== "undefined" &&
    "switch" in HTMLInputElement.prototype &&
    navigator.maxTouchPoints > 0 &&
    /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
  );
}

/**
 * Vibrates on coarse-pointer devices supporting the Vibration API (Android).
 * Safari has no Vibration API, so iOS tap feedback comes from `<Haptic />`.
 */
export function haptic(kind: HapticKind): void {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function" ||
    prefersReducedMotion() ||
    !window.matchMedia?.(TOUCH_QUERY).matches
  ) {
    return;
  }

  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Haptic feedback must never break the underlying action.
  }
}
