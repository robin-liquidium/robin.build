"use client";

import { useSyncExternalStore } from "react";
import {
  type HapticKind,
  haptic,
  isIosSwitchHapticsSupported,
  prefersReducedMotion,
} from "@/lib/haptics";

type HapticMode = "switch" | "vibrate" | "off";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
// Interactive descendants that manage their own taps inside a clickable card/row.
const NESTED_CONTROL_SELECTOR =
  "a, button, input, select, textarea, summary, [role=button]";

/** Subscribes to prefers-reduced-motion changes so haptics turn off live. */
function subscribeHapticEnvironment(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) {
    return () => {};
  }
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

/** Resolves the active haptic strategy on the client. */
function getHapticMode(): HapticMode {
  if (prefersReducedMotion()) return "off";
  return isIosSwitchHapticsSupported() ? "switch" : "vibrate";
}

/** A table cell's haptic stands for its enclosing row (`<tr>`). */
function hostOf(element: HTMLElement): HTMLElement | null {
  const parent = element.parentElement;
  if (parent instanceof HTMLTableCellElement) {
    return parent.parentElement;
  }
  return parent;
}

/**
 * Adds native-feeling tap haptics to its parent element (which MUST be positioned,
 * e.g. `relative`, `absolute`, `fixed`, or `sticky`).
 *
 * - On iOS (including iOS 26.5+ / iOS 27 where scripted `label.click()` is silent):
 *   lays an invisible `<label>` with a hidden `<input type="checkbox" switch>` over
 *   the host. A real finger tap flips the switch, plays the system Taptic tick,
 *   and forwards the click to the host. Swiping over a `<label>` still scrolls the
 *   page normally (unlike touching the switch directly). Non-touch / modified
 *   pointerdowns (e.g. iPad trackpad or Cmd+Click) pass straight through to the host.
 * - On Android / non-iOS touch devices: listens for clicks on the host and calls
 *   `navigator.vibrate()` with short 10-25ms pulses.
 * - On desktop and for `prefers-reduced-motion: reduce` users: silent no-op.
 *
 * Placement rules:
 * - Plain buttons/links: place `<Haptic />` LAST inside the positioned host.
 * - Clickable cards/rows holding inner buttons: place `<Haptic />` FIRST so inner
 *   positioned buttons stay above the overlay.
 * - Table rows: place `<Haptic />` first in each `relative` `<td>` rather than on `<tr>`.
 * - Never place `<Haptic />` inside a `<label>`.
 */
export function Haptic({
  kind = "light",
  silent = false,
}: {
  kind?: HapticKind;
  silent?: boolean;
}) {
  // Render nothing during SSR so server and initial client markup always match.
  const mode = useSyncExternalStore(
    subscribeHapticEnvironment,
    getHapticMode,
    () => null,
  );

  if (mode === null || mode === "off" || silent) {
    return null;
  }

  if (mode === "switch") {
    return (
      <label
        aria-hidden="true"
        aria-label="Haptic feedback"
        data-haptic-switch=""
        ref={(label) => {
          if (!label) return;
          let cleanupRestore: (() => void) | null = null;

          const onPointerDown = (event: PointerEvent) => {
            if (
              event.pointerType === "touch" &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey &&
              !event.shiftKey
            ) {
              return;
            }
            // Let trackpad/mouse and modified clicks hit the host natively
            // so Cmd+Click new-tab and native pointer behavior stay intact.
            cleanupRestore?.();
            label.style.pointerEvents = "none";
            const restore = () => {
              cleanupRestore = null;
              document.removeEventListener("pointerup", restore, true);
              document.removeEventListener("pointercancel", restore, true);
              window.setTimeout(
                () => label.style.removeProperty("pointer-events"),
                0,
              );
            };
            cleanupRestore = () => {
              document.removeEventListener("pointerup", restore, true);
              document.removeEventListener("pointercancel", restore, true);
              label.style.removeProperty("pointer-events");
            };
            document.addEventListener("pointerup", restore, true);
            document.addEventListener("pointercancel", restore, true);
          };

          const forward = (event: MouseEvent) => {
            // Stop the switch's bubbled click and replay a single click on the host.
            event.stopPropagation();
            if (event.target === label) {
              hostOf(label)?.click();
            }
          };

          label.addEventListener("pointerdown", onPointerDown);
          label.addEventListener("click", forward);
          return () => {
            cleanupRestore?.();
            label.removeEventListener("pointerdown", onPointerDown);
            label.removeEventListener("click", forward);
          };
        }}
        className="absolute inset-0 cursor-[inherit] [-webkit-tap-highlight-color:transparent] [:disabled>&]:hidden"
      >
        <input
          type="checkbox"
          tabIndex={-1}
          // React does not know the HTML `switch` attribute, so attach it via ref.
          ref={(input) => {
            input?.setAttribute("switch", "");
          }}
          className="pointer-events-none absolute size-px opacity-0"
        />
      </label>
    );
  }

  return (
    <span
      hidden
      ref={(marker) => {
        if (!marker) return;
        // When every cell of a table row has a <Haptic />, only the first vibrates.
        const cell = marker.parentElement;
        if (cell instanceof HTMLTableCellElement && cell.cellIndex > 0) {
          return;
        }
        const host = hostOf(marker);
        if (!host) return;

        const onClick = (event: MouseEvent) => {
          const control =
            event.target instanceof Element &&
            event.target.closest(NESTED_CONTROL_SELECTOR);
          if (control && control !== host && host.contains(control)) {
            return;
          }
          haptic(kind);
        };
        host.addEventListener("click", onClick);
        return () => host.removeEventListener("click", onClick);
      }}
    />
  );
}
