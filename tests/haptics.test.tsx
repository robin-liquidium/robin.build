import { act, fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, type Mock, vi } from "bun:test";
import { Haptic } from "@/components/ui/haptic";
import {
  HAPTIC_PATTERNS,
  haptic,
  isIosSwitchHapticsSupported,
  prefersReducedMotion,
} from "@/lib/haptics";

const ORIGINAL_USER_AGENT = navigator.userAgent;
const ORIGINAL_MAX_TOUCH_POINTS = navigator.maxTouchPoints;
const ORIGINAL_VIBRATE = navigator.vibrate;
const ORIGINAL_MATCH_MEDIA = window.matchMedia;

/** Configures matchMedia responses for coarse pointer and reduced motion queries. */
function mockMediaQueries(options: {
  coarse?: boolean;
  reducedMotion?: boolean;
}) {
  let reducedMotionListener: (() => void) | null = null;
  let reducedMotionMatches = options.reducedMotion ?? false;

  (window.matchMedia as Mock<typeof window.matchMedia>).mockImplementation(
    (query: string) => ({
      addEventListener: vi.fn((_event: string, listener: () => void) => {
        if (query === "(prefers-reduced-motion: reduce)") {
          reducedMotionListener = listener;
        }
      }),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches:
        query === "(pointer: coarse)"
          ? Boolean(options.coarse)
          : query === "(prefers-reduced-motion: reduce)"
            ? reducedMotionMatches
            : false,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  );

  return {
    setReducedMotion(next: boolean) {
      reducedMotionMatches = next;
      reducedMotionListener?.();
    },
  };
}

/** Configures globals to mimic Safari on an iPhone running iOS 27. */
function actAsIphone() {
  Object.defineProperty(HTMLInputElement.prototype, "switch", {
    configurable: true,
    value: false,
  });
  Object.defineProperty(navigator, "maxTouchPoints", {
    configurable: true,
    value: 5,
  });
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X)",
  });
}

afterEach(() => {
  Reflect.deleteProperty(HTMLInputElement.prototype, "switch");
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: ORIGINAL_USER_AGENT,
  });
  Object.defineProperty(navigator, "maxTouchPoints", {
    configurable: true,
    value: ORIGINAL_MAX_TOUCH_POINTS,
  });
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    value: ORIGINAL_VIBRATE,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: ORIGINAL_MATCH_MEDIA,
  });
});

describe("haptics utilities", () => {
  it("detects reduced motion and iOS switch support", () => {
    mockMediaQueries({ reducedMotion: true });
    expect(prefersReducedMotion()).toBe(true);
    expect(isIosSwitchHapticsSupported()).toBe(false);

    actAsIphone();
    expect(isIosSwitchHapticsSupported()).toBe(true);
  });

  it("vibrates on coarse-pointer devices and ignores unsupported or throwing environments", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: vibrate,
    });

    mockMediaQueries({ coarse: true, reducedMotion: false });
    haptic("success");
    expect(vibrate).toHaveBeenCalledWith(HAPTIC_PATTERNS.success);

    vibrate.mockClear();
    mockMediaQueries({ coarse: false, reducedMotion: false });
    haptic("light");
    expect(vibrate).not.toHaveBeenCalled();

    mockMediaQueries({ coarse: true, reducedMotion: true });
    haptic("light");
    expect(vibrate).not.toHaveBeenCalled();

    vibrate.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    mockMediaQueries({ coarse: true, reducedMotion: false });
    expect(() => haptic("error")).not.toThrow();

    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: undefined,
    });
    expect(() => haptic("selection")).not.toThrow();
  });
});

describe("Haptic component", () => {
  it("renders nothing during SSR", () => {
    const html = renderToStaticMarkup(
      <button type="button" className="relative">
        Tap
        <Haptic />
      </button>,
    );
    expect(html).not.toContain("<label");
    expect(html).not.toContain("<span");
  });

  it("vibrates on non-iOS host clicks, respects silent and reduced motion, and handles table rows", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: vibrate,
    });
    const media = mockMediaQueries({ coarse: true, reducedMotion: false });

    const { container, rerender } = render(
      <button type="button" className="relative">
        Pick
        <Haptic kind="selection" silent />
      </button>,
    );
    fireEvent.click(container.querySelector("button") as HTMLElement);
    expect(vibrate).not.toHaveBeenCalled();

    rerender(
      <button type="button" className="relative">
        Pick
        <Haptic kind="selection" />
      </button>,
    );
    fireEvent.click(container.querySelector("button") as HTMLElement);
    expect(vibrate).toHaveBeenCalledWith(HAPTIC_PATTERNS.selection);

    vibrate.mockClear();
    act(() => {
      media.setReducedMotion(true);
    });
    fireEvent.click(container.querySelector("button") as HTMLElement);
    expect(vibrate).not.toHaveBeenCalled();

    act(() => {
      media.setReducedMotion(false);
    });
    rerender(
      <table>
        <tbody>
          <tr>
            <td className="relative">
              <Haptic />
              Row
            </td>
            <td className="relative">
              <Haptic />
              <button type="button">Inner</button>
            </td>
          </tr>
        </tbody>
      </table>,
    );

    // Nested button inside a cell does not trigger the row haptic
    fireEvent.click(container.querySelector("button") as HTMLElement);
    expect(vibrate).not.toHaveBeenCalled();

    // Clicking any cell in the row vibrates once via the first cell's listener
    const secondCell = container.querySelectorAll("td")[1];
    expect(secondCell).toBeDefined();
    if (secondCell) fireEvent.click(secondCell);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(HAPTIC_PATTERNS.light);
  });

  it("renders a native switch label overlay on iOS, forwards taps, and passes through mouse/modified clicks", () => {
    vi.useFakeTimers();
    actAsIphone();
    mockMediaQueries({ coarse: true, reducedMotion: false });
    const onClick = vi.fn();

    const { container, unmount } = render(
      <button type="button" className="relative" onClick={onClick}>
        Tap me
        <Haptic />
      </button>,
    );

    const label = container.querySelector(
      "label[data-haptic-switch]",
    ) as HTMLLabelElement;
    const input = label.querySelector("input") as HTMLInputElement;
    expect(label).toHaveAttribute("aria-hidden", "true");
    expect(input.hasAttribute("switch")).toBe(true);

    // Plain touch pointerdown keeps overlay active
    fireEvent.pointerDown(label, { pointerType: "touch" });
    expect(label.style.pointerEvents).toBe("");

    // Clicking the label flips the switch and clicks the host once
    fireEvent.click(label);
    expect(input.checked).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(1);

    // Mouse / trackpad pointerdown temporarily disables overlay pointer-events and restores on pointerup
    fireEvent.pointerDown(label, { pointerType: "mouse" });
    expect(label.style.pointerEvents).toBe("none");
    fireEvent.pointerUp(document);
    act(() => {
      vi.advanceTimersByTime(10);
    });
    expect(label.style.pointerEvents).toBe("");

    // Unmounting mid-pointerdown cleans up listeners cleanly
    fireEvent.pointerDown(label, { pointerType: "touch", metaKey: true });
    expect(label.style.pointerEvents).toBe("none");
    unmount();

    // Table cell overlay forwards click to its enclosing <tr>
    const onRowClick = vi.fn();
    const rowView = render(
      <table>
        <tbody>
          <tr onClick={onRowClick}>
            <td className="relative">
              <Haptic />
              Cell 1
            </td>
            <td className="relative">
              <Haptic />
              Cell 2
            </td>
          </tr>
        </tbody>
      </table>,
    );
    const secondLabel = rowView.container.querySelectorAll("label")[1];
    expect(secondLabel).toBeDefined();
    if (secondLabel) fireEvent.click(secondLabel);
    expect(onRowClick).toHaveBeenCalledTimes(1);

    // Silent renders nothing on iOS
    const silentView = render(
      <button type="button" className="relative">
        Quiet
        <Haptic silent />
      </button>,
    );
    expect(silentView.container.querySelector("label")).toBeNull();
    vi.useRealTimers();
  });

  it("handles environments without matchMedia gracefully", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: undefined,
    });
    expect(prefersReducedMotion()).toBe(false);
    const { container, unmount } = render(
      <button type="button" className="relative">
        Plain
        <Haptic />
      </button>,
    );
    expect(container.querySelector("span")).not.toBeNull();
    unmount();
  });
});
