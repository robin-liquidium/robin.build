import { SITE_URL } from "@/lib/site";

export type BlogBlock =
  | {
      type: "paragraph";
      text: string;
    }
  | {
      type: "heading";
      text: string;
    }
  | {
      type: "list";
      items: string[];
    }
  | {
      type: "code";
      language: string;
      code: string;
    }
  | {
      type: "link";
      href: string;
      label: string;
    };

export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  readingTime: string;
  tags: string[];
  content: BlogBlock[];
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "ios-27-web-haptics",
    title: "Haptic feedback on the web for iOS 27 (and why web-haptics broke)",
    description:
      "How to add real mobile haptic feedback to web apps on iOS 26.5 and iOS 27 after WebKit broke scripted switch clicks, with copy-paste React code, Android Vibration API support, and production pitfalls from Liquidium.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "7 min read",
    tags: ["ios", "safari", "haptics", "react", "web"],
    content: [
      {
        type: "paragraph",
        text: "I want our web apps to feel as close to native apps as a browser allows. Fast load times and low latency are the baseline. Making an app feel good in your hand takes sharp UI design, responsive animations, and haptic feedback.",
      },
      {
        type: "paragraph",
        text: "If you are reading this on an iPhone or Android phone right now, tap any button, desktop icon, dock item, or calculator key on robin.build. You will feel a crisp native tap on every press. This site is open source and runs the exact implementation in this post.",
      },
      {
        type: "heading",
        text: "Why web-haptics broke on iOS 26.5 and iOS 27",
      },
      {
        type: "paragraph",
        text: 'Safari has never implemented the navigator.vibrate() Vibration API. For a while, web apps worked around that by using Safari\'s native <input type="checkbox" switch> control, which triggers a real Taptic Engine tick when toggled.',
      },
      {
        type: "paragraph",
        text: 'We originally built mobile haptics on Liquidium.fi on top of Lochie\'s web-haptics library. That library mounted a hidden <label> wrapping an <input type="checkbox" switch> and called label.click() from JavaScript whenever you wanted a buzz.',
      },
      {
        type: "paragraph",
        text: "Then iOS 26.5 shipped (tracked in WebKit/WebKit#65327), and iOS 27 keeps the same restriction: WebKit now plays the native switch haptic only when a real finger tap lands on the switch or its <label>. Calling label.click() from JavaScript goes completely silent.",
      },
      {
        type: "paragraph",
        text: "We also noticed a second issue on Android. PWM-encoded vibration patterns break short presets into sub-10ms pulses that many phone motors drop or play weakly. Plain 10ms to 25ms pulses via navigator.vibrate() feel noticeably cleaner.",
      },
      {
        type: "heading",
        text: "The fix: put a real switch label over the tap target",
      },
      {
        type: "paragraph",
        text: "Instead of clicking a hidden switch from JavaScript after a button press, flip the order of events so the user's finger taps the real <label> directly.",
      },
      {
        type: "paragraph",
        text: 'On iOS Safari, every tappable control renders an invisible <label aria-hidden="true"> stretched across the host with position: absolute and inset: 0. Inside that label sits a 1x1 hidden <input type="checkbox" switch> with pointer-events: none and opacity: 0.',
      },
      {
        type: "list",
        items: [
          "The finger lands on the <label>. Safari flips the hidden <input switch> and fires a real Taptic Engine tick.",
          "The label's click listener calls event.stopPropagation() so the switch's bubbled click does not double-fire or confuse parent handlers.",
          "When event.target === label, the listener calls host.click() so the button's onClick handler, link navigation, or form submission runs normally.",
          "Because the finger touches a <label> instead of the <input switch> itself, vertical swipes still scroll the page smoothly. Touching a raw switch input hijacks swipes to drag the toggle thumb.",
        ],
      },
      {
        type: "paragraph",
        text: "On Android and other touch browsers with navigator.vibrate(), the same component renders a hidden marker span and listens for clicks on its parent, firing a 10ms to 25ms pulse gated on (pointer: coarse). Desktop browsers and users with prefers-reduced-motion: reduce get a silent no-op.",
      },
      {
        type: "heading",
        text: "Copy-paste implementation (live on robin.build)",
      },
      {
        type: "paragraph",
        text: "We use this exact two-file setup across Liquidium.fi, Liquidium.WTF, and robin.build. It has zero external dependencies. First, create lib/haptics.ts for feature detection and Android vibration patterns:",
      },
      {
        type: "code",
        language: "ts",
        code: `"use client";

export type HapticKind =
  | "selection"
  | "light"
  | "success"
  | "warning"
  | "error";

export const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  selection: 10,
  light: 15,
  success: [15, 60, 25],
  warning: [25, 80, 25],
  error: [25, 40, 25, 40, 25],
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

export function isIosSwitchHapticsSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  return (
    "switch" in HTMLInputElement.prototype &&
    navigator.maxTouchPoints > 0 &&
    /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
  );
}

export function haptic(kind: HapticKind): void {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    typeof navigator.vibrate !== "function" ||
    prefersReducedMotion() ||
    !window.matchMedia?.("(pointer: coarse)").matches
  ) {
    return;
  }
  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Feedback must never break the underlying action.
  }
}`,
      },
      {
        type: "paragraph",
        text: "Next, create components/ui/haptic.tsx. It uses useSyncExternalStore with a null server snapshot so SSR and hydration always match:",
      },
      {
        type: "code",
        language: "tsx",
        code: `"use client";

import { useSyncExternalStore } from "react";
import {
  type HapticKind,
  haptic,
  isIosSwitchHapticsSupported,
  prefersReducedMotion,
} from "@/lib/haptics";

type HapticMode = "switch" | "vibrate" | "off";
const NESTED_CONTROL =
  "a, button, input, select, textarea, summary, [role=button]";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getMode(): HapticMode {
  if (prefersReducedMotion()) return "off";
  return isIosSwitchHapticsSupported() ? "switch" : "vibrate";
}

function hostOf(element: HTMLElement): HTMLElement | null {
  const parent = element.parentElement;
  if (parent instanceof HTMLTableCellElement) return parent.parentElement;
  return parent;
}

export function Haptic({
  kind = "light",
  silent = false,
}: {
  kind?: HapticKind;
  silent?: boolean;
}) {
  const mode = useSyncExternalStore(subscribe, getMode, () => null);
  if (mode === null || mode === "off" || silent) return null;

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
            event.stopPropagation();
            if (event.target === label) hostOf(label)?.click();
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
        const cell = marker.parentElement;
        if (cell instanceof HTMLTableCellElement && cell.cellIndex > 0) return;
        const host = hostOf(marker);
        if (!host) return;
        const onClick = (event: MouseEvent) => {
          const control =
            event.target instanceof Element
              ? event.target.closest(NESTED_CONTROL)
              : null;
          if (control && control !== host && host.contains(control)) return;
          haptic(kind);
        };
        host.addEventListener("click", onClick);
        return () => host.removeEventListener("click", onClick);
      }}
    />
  );
}`,
      },
      {
        type: "paragraph",
        text: "Drop <Haptic /> inside your shared Button primitive (with relative positioning and Radix Slottable if you support asChild) and on any custom buttons, tabs, or tiles:",
      },
      {
        type: "code",
        language: "tsx",
        code: `// Shared Button primitive
<Comp className={cn("relative ...", className)} ref={ref} {...props}>
  {asChild ? <Slottable>{children}</Slottable> : children}
  {variant !== "link" && <Haptic />}
</Comp>

// Tab or picker option (stay silent when already selected)
<button type="button" className="relative ..." onClick={() => select(id)}>
  {label}
  <Haptic kind="selection" silent={isSelected} />
</button>`,
      },
      {
        type: "paragraph",
        text: 'Note why the switch attribute is attached inside a ref: React does not recognize the HTML switch attribute on <input> yet, so setting input.setAttribute("switch", "") directly avoids warnings and ensures Safari renders a real native switch.',
      },
      {
        type: "paragraph",
        text: "On static Astro marketing sites (like liquidium.fi and liquidium.wtf), we use the same overlay technique without wrapping every button in React: a small bindHaptics() script watches the DOM with a MutationObserver and attaches the invisible switch <label> to leaf buttons, summaries, and links once islands finish hydrating.",
      },
      {
        type: "heading",
        text: "Production pitfalls we hit on Liquidium",
      },
      {
        type: "paragraph",
        text: "The overlay itself is ~100 lines of code. Most of the real work on Liquidium.fi and Liquidium.WTF was catching edge cases where an invisible <label> interacts badly with layout, Radix primitives, or Safari quirks. If you are adding this to a real app, check every one of these:",
      },
      {
        type: "list",
        items: [
          "Missing position: relative on the host (worst bug). Because the iOS <label> uses position: absolute; inset: 0, forgetting relative on the parent makes the overlay escape its button and cover the nearest positioned ancestor, such as an entire modal or header. Every tap inside that container then clicks the one unpositioned button. We hit this in production on both Liquidium apps and added a static TypeScript AST test in CI to fail builds whenever a <Haptic /> host lacks guaranteed positioning.",
          "Radix DropdownMenu triggers staying silent. Radix opens dropdown menus on pointerdown, and an open menu blocks pointer events outside itself. By the time the user lifts their finger and the browser fires click, the trigger is covered and the switch label never ticks. Fix: for non-mouse pointerdown on touch, call event.preventDefault() so Radix waits, then toggle the menu open in onClick instead. Mouse and keyboard keep Radix's default behavior.",
          "Nesting <Haptic /> inside a <label>. HTML forbids nested <label> tags. Putting <Haptic /> inside a component wrapped by a <label> causes broken click forwarding or double toggles. Never mount <Haptic /> inside a label subtree.",
          "Clickable <tr> table rows in Safari. Older Safari builds ignored position: relative on <tr>, so a row-level overlay stretched over the entire <table>. Put <Haptic /> first inside each relative <td> instead, let hostOf() climb from HTMLTableCellElement to its <tr>, and fire Android navigator.vibrate() only on cellIndex === 0.",
          "Clickable cards with buttons inside them. Place <Haptic /> last inside plain buttons and links, and first inside clickable cards or rows that contain inner buttons. Later positioned controls (such as Button) stack above the card's overlay so inner taps stay isolated.",
          "SSR and island hydration mismatches. Never render the <label> during SSR; useSyncExternalStore with a () => null server snapshot keeps markup identical on first paint. If you use a DOM MutationObserver on Astro or partial-hydration islands, wait until the island has hydrated before appending foreign <label> nodes inside React-owned subtrees.",
          "iPad trackpads and Cmd+Click on links. iPadOS desktop-mode user agents include Macintosh and maxTouchPoints > 0, so they match iOS switch detection. Replaying host.click() from JavaScript loses trusted Cmd+Click new-tab behavior on anchor tags. The pointerdown handler above temporarily sets pointer-events: none on the overlay for non-touch or modifier clicks so desktop-style clicks hit the original link directly.",
          "Disabled buttons and already-active tabs. Add [:disabled>&]:hidden on the <label> so disabled buttons stay silent, pass silent={isActive} on active tabs or options, and honor prefers-reduced-motion: reduce.",
        ],
      },
      {
        type: "heading",
        text: "What iOS web haptics still cannot do",
      },
      {
        type: "paragraph",
        text: "There are two hard limits on iOS Safari today. First, you only get the single native switch tick, with no control over intensity or custom patterns. Second, haptics only fire on direct user taps. You cannot buzz asynchronously when a transaction confirms three seconds later, when a copy action completes, or when a toast appears.",
      },
      {
        type: "paragraph",
        text: 'For those async outcomes, call haptic("success"), haptic("warning"), or haptic("error") directly. Android phones play the full pattern through navigator.vibrate(), and iOS treats the call as a clean no-op.',
      },
      {
        type: "heading",
        text: "Quick checklist if you hand this post to an AI agent",
      },
      {
        type: "list",
        items: [
          "Add lib/haptics.ts and components/ui/haptic.tsx from the snippets above.",
          "Ensure every element containing <Haptic /> has explicit positioning (relative, absolute, fixed, or sticky).",
          "Put <Haptic /> last in plain buttons/links and first in clickable cards or table cells that hold nested buttons.",
          "Check every Radix DropdownMenuTrigger so touch taps open on click rather than pointerdown.",
          "Never render <Haptic /> inside a <label>, and pass silent={true} for already-selected tabs or options.",
          "Test on a real iPhone running iOS 26.5+ or iOS 27 (the iOS Simulator has no Taptic Engine) and verify vertical scrolling still works when swiping from on top of a button.",
        ],
      },
      {
        type: "heading",
        text: "Live code and examples",
      },
      {
        type: "link",
        href: "https://github.com/robin-liquidium/robin.build/blob/main/components/ui/haptic.tsx",
        label: "Haptic component source on GitHub (robin.build)",
      },
      {
        type: "link",
        href: "https://github.com/robin-liquidium/robin.build/blob/main/lib/haptics.ts",
        label: "Haptics utility source on GitHub (robin.build)",
      },
      {
        type: "link",
        href: "https://liquidium.fi",
        label: "Try it live on Liquidium.fi",
      },
      {
        type: "link",
        href: "https://liquidium.wtf",
        label: "Try it live on Liquidium.WTF",
      },
    ],
  },
  {
    slug: "ios-safari-keyboard-bottom-drawers",
    title: "Fixing iOS Safari bottom drawers when the virtual keyboard opens",
    description:
      "Why Vaul's built-in repositionInputs double-shifts bottom sheets on iOS Safari, and how to anchor mobile drawers cleanly above the virtual keyboard using window.visualViewport.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "6 min read",
    tags: ["ios", "safari", "mobile", "react", "ux"],
    content: [
      {
        type: "paragraph",
        text: "Bottom sheets feel great on mobile until you tap an input inside one on iOS Safari. Half the time the drawer rockets halfway off the top of the screen, gets clipped under the Dynamic Island, or stays stuck at a weird pixel height after you close the keyboard.",
      },
      {
        type: "paragraph",
        text: "We hit this across forms, token pickers, and deposit flows on Liquidium.fi. The culprit was how most drawer libraries try to reposition inputs when the virtual keyboard opens.",
      },
      {
        type: "heading",
        text: "Why Vaul's repositionInputs double-shifts on iOS Safari",
      },
      {
        type: "paragraph",
        text: "When you focus a text input inside a position: fixed drawer on iOS Safari, two things happen at once. First, window.visualViewport.height shrinks by the keyboard height. Second, Safari often scrolls the visual viewport itself, making window.visualViewport.offsetTop non-zero.",
      },
      {
        type: "paragraph",
        text: "Vaul's default repositionInputs logic sets style.bottom = innerHeight - visualViewport.height without subtracting visualViewport.offsetTop. That double-counts the scroll offset and pushes the drawer upward past the top of the screen. Even worse, Vaul writes an inline style.height in pixels while the keyboard is open and can leave that stale height behind after the keyboard dismisses.",
      },
      {
        type: "heading",
        text: "The fix: declarative visualViewport math and maxHeight",
      },
      {
        type: "paragraph",
        text: "Disable repositionInputs on standard bottom drawers, compute the exact visual viewport bounds yourself, and cap maxHeight instead of locking height:",
      },
      {
        type: "code",
        language: "ts",
        code: `const KEYBOARD_HEIGHT_THRESHOLD_PX = 60;
const KEYBOARD_TOP_CLEARANCE_PX = 16;
const MIN_KEYBOARD_DRAWER_MAX_HEIGHT_PX = 120;
const PINCH_ZOOM_SCALE_THRESHOLD = 1.01;

export type DrawerKeyboardLayout =
  | { isKeyboardOpen: false }
  | {
      isKeyboardOpen: true;
      bottomPx: number;
      maxHeightPx: number;
      topPx: number | null;
    };

export function computeDrawerKeyboardLayout(params: {
  innerHeight: number;
  visualViewportHeight: number;
  visualViewportOffsetTop: number;
  visualViewportScale?: number;
  isTopPinned?: boolean;
}): DrawerKeyboardLayout {
  if (
    params.visualViewportScale !== undefined &&
    params.visualViewportScale > PINCH_ZOOM_SCALE_THRESHOLD
  ) {
    return { isKeyboardOpen: false };
  }

  const keyboardDelta = params.innerHeight - params.visualViewportHeight;
  if (keyboardDelta <= KEYBOARD_HEIGHT_THRESHOLD_PX) {
    return { isKeyboardOpen: false };
  }

  const clampedOffsetTop = Math.max(0, params.visualViewportOffsetTop);
  const bottomPx = Math.max(
    0,
    Math.round(
      params.innerHeight - (clampedOffsetTop + params.visualViewportHeight),
    ),
  );
  const maxHeightPx = Math.max(
    MIN_KEYBOARD_DRAWER_MAX_HEIGHT_PX,
    Math.floor(params.visualViewportHeight - KEYBOARD_TOP_CLEARANCE_PX),
  );
  const topPx = params.isTopPinned
    ? Math.round(clampedOffsetTop + KEYBOARD_TOP_CLEARANCE_PX)
    : null;

  return { isKeyboardOpen: true, bottomPx, maxHeightPx, topPx };
}`,
      },
      {
        type: "paragraph",
        text: "Then convert that layout into inline styles on the drawer container. For tall searchable sheets (like token pickers), pin both top and bottom so filtering results never makes the input jump:",
      },
      {
        type: "code",
        language: "ts",
        code: `export function buildDrawerKeyboardStyle(
  layout: DrawerKeyboardLayout,
): React.CSSProperties | undefined {
  if (!layout.isKeyboardOpen) return undefined;

  if (layout.topPx !== null) {
    return {
      top: \`\${layout.topPx}px\`,
      bottom: \`\${layout.bottomPx}px\`,
      marginTop: 0,
      minHeight: 0,
    };
  }

  return {
    bottom: \`\${layout.bottomPx}px\`,
    maxHeight: \`\${layout.maxHeightPx}px\`,
    minHeight: 0,
  };
}`,
      },
      {
        type: "heading",
        text: "Edge cases that bite in real apps",
      },
      {
        type: "list",
        items: [
          "Pinch zoom looks like a keyboard if you only check innerHeight - visualViewport.height. Guard on visualViewport.scale > 1.01 so zooming does not collapse your drawer.",
          "Listen to both visualViewport resize and scroll events, coalescing updates inside requestAnimationFrame so Safari's keyboard animation stays smooth.",
          "Skip keyboard repositioning on non-text inputs (checkbox, radio, button, range, switch) so tapping a toggle inside a sheet does not flicker the layout.",
          "Keep internal scroll containers set to min-h-0 flex-1 overflow-y-auto overscroll-contain with pb-[calc(1rem+env(safe-area-inset-bottom))] so the last button stays reachable above the home indicator.",
          "If a drawer still opts into Vaul's repositionInputs (such as a snap-point or side drawer), clear stale inline height and bottom styles on focusout and visibilitychange once the keyboard closes.",
        ],
      },
      {
        type: "heading",
        text: "Checklist for your agent",
      },
      {
        type: "list",
        items: [
          "Set repositionInputs={false} by default on bottom drawers without snap points.",
          "Add computeDrawerKeyboardLayout() using visualViewport.offsetTop + visualViewport.height and scale <= 1.01.",
          "Apply bottom and maxHeight (never locked height) while the keyboard is open, and clear inline styles when it closes.",
          "Test focusing and blurring an input inside a bottom drawer on a real iPhone in Safari, both at scrollY === 0 and after scrolling down the page.",
        ],
      },
    ],
  },
  {
    slug: "progressive-glass-blur-mobile-tab-bar",
    title: "Progressive glass blur edges and native-feeling mobile tab bars",
    description:
      "How to build a native iOS-style floating mobile bottom tab bar with seamless 3-layer progressive frosted glass edges, spring active pills, safe-area padding, and scroll-safe compacting.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "5 min read",
    tags: ["css", "mobile", "ios", "animations", "ui"],
    content: [
      {
        type: "paragraph",
        text: "A single backdrop-blur-xl div pinned to the bottom of a mobile screen always has a visible razor-sharp horizontal edge where blurred content snaps to sharp content. Native iOS toolbars fade their blur smoothly into the page.",
      },
      {
        type: "paragraph",
        text: "We built a floating pill tab bar for Liquidium.fi and ported the exact same pattern to the mobile taskbar on robin.build. If you open robin.build on a phone, the bottom bar is running this code.",
      },
      {
        type: "heading",
        text: "The 3-layer progressive glass scrim",
      },
      {
        type: "paragraph",
        text: "CSS still lacks a single variable-radius backdrop-filter property, so you stack three overlapping full-width layers behind the pill with progressively stronger blur radii and tighter bottom-up gradient masks:",
      },
      {
        type: "code",
        language: "tsx",
        code: `const GLASS_EDGE_LAYERS = [
  "backdrop-blur-[4px] [mask-image:linear-gradient(to_top,black_0%,black_70%,transparent_100%)]",
  "backdrop-blur-[10px] [mask-image:linear-gradient(to_top,black_0%,black_55%,transparent_85%)]",
  "backdrop-blur-xl backdrop-saturate-150 [mask-image:linear-gradient(to_top,black_0%,black_40%,transparent_70%)]",
];

<div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-24">
  {GLASS_EDGE_LAYERS.map((layer) => (
    <div key={layer} className={cn("absolute inset-0", layer)} />
  ))}
  <div className="absolute inset-0 bg-gradient-to-t from-background/60 to-background/0" />
</div>`,
      },
      {
        type: "paragraph",
        text: "Each layer fades out at a different height, so the eye sees a continuous frost ramp from sharp content down into the floating pill instead of a hard box.",
      },
      {
        type: "heading",
        text: "Thumb-sized tabs, spring pills, and safe areas",
      },
      {
        type: "paragraph",
        text: "Small 36px icon-only bars feel cramped on a phone. Give every tab an h-14 (56px) touch target, show both the 20px icon and a short label, add touch-manipulation and motion-safe:active:scale-95, and animate the active background pill with a shared Framer Motion layoutId:",
      },
      {
        type: "code",
        language: "tsx",
        code: `<nav
  aria-label="Taskbar"
  className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.5625rem,env(safe-area-inset-bottom))]"
>
  <div className="pointer-events-auto mx-auto flex w-full max-w-md gap-1 rounded-full border border-border/50 bg-popover/70 p-1.5 shadow-lg backdrop-blur-xl backdrop-saturate-150">
    {items.map((item) => (
      <button
        key={item.label}
        type="button"
        onClick={item.onClick}
        className="relative flex h-14 min-w-0 flex-1 touch-manipulation select-none flex-col items-center justify-center gap-1 rounded-full text-[10px] font-medium motion-safe:active:scale-95"
      >
        {item.active && (
          <motion.span
            aria-hidden="true"
            layoutId="mobile-tab-key"
            initial={false}
            transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
            className="pointer-events-none absolute inset-0 rounded-full bg-foreground/10"
          />
        )}
        <item.icon className="relative size-5 shrink-0" />
        <span className="relative max-w-full truncate px-0.5 leading-none">
          {item.label}
        </span>
        <Haptic kind="selection" />
      </button>
    ))}
  </div>
</nav>`,
      },
      {
        type: "heading",
        text: "Pitfalls we hit when shrinking the bar on scroll",
      },
      {
        type: "list",
        items: [
          "iOS drawer scroll-lock fakeouts: when a bottom drawer opens on iOS Safari, Vaul pins document.body with position: fixed and restores scrollY when it closes. A naive scroll listener interprets that restore as a downward scroll and collapses the tab bar. Watch document.body.style for position === 'fixed' with a MutationObserver and ignore the first scroll event after unpinning.",
          "Scroll jitter: ignore scroll deltas smaller than 8px and do not compact until past 80px from the top, otherwise tiny thumb wobbles bounce the bar between compact and full states.",
          "Missing viewport-fit=cover: env(safe-area-inset-bottom) evaluates to 0px on iOS Safari unless your viewport meta tag includes viewport-fit=cover.",
          "Duplicate buttons in DOM: if you use one responsive <nav> with sm: breakpoint classes instead of mounting separate mobile and desktop navbars, you keep hydration clean and avoid duplicate accessible button names.",
        ],
      },
      {
        type: "link",
        href: "https://github.com/robin-liquidium/robin.build/blob/main/components/ui/dock.tsx",
        label: "See the live Dock and mobile tab bar source on GitHub",
      },
    ],
  },
  {
    slug: "browser-ios-pwa-push-notifications",
    title: "Browser and iOS PWA push notifications that users actually enable",
    description:
      "How Web Push works on desktop browsers and iOS Safari PWAs, how to wire Service Workers and VAPID deep links without spamming permission prompts, and why you still need Telegram or email fallbacks.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "6 min read",
    tags: ["pwa", "notifications", "ios", "safari", "web"],
    content: [
      {
        type: "paragraph",
        text: "Web Push has a bad reputation because most sites fire Notification.requestPermission() two seconds after first load. Users reflexively hit Block, and once a browser stores denied permission, you cannot ask again.",
      },
      {
        type: "paragraph",
        text: "Done properly, browser and iOS PWA push notifications turn a web app into something that wakes you up when a loan approaches liquidation, an offer gets filled, or an async job finishes.",
      },
      {
        type: "heading",
        text: "What iOS Safari requires before PushManager even exists",
      },
      {
        type: "paragraph",
        text: "On desktop Chrome, Firefox, Edge, and Android Chrome, Web Push works in a normal browser tab. On iOS Safari, PushManager and Notification are completely undefined until the user adds your site to their Home Screen and opens it as a standalone PWA.",
      },
      {
        type: "list",
        items: [
          "Ship a valid web app manifest with display: 'standalone' (or 'fullscreen') and proper 180px/192px/512px icons.",
          "Detect iOS non-standalone mode via (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) && !window.matchMedia('(display-mode: standalone)').matches and show a short 'Add to Home Screen to enable alerts' step instead of a broken toggle.",
          "Call Notification.requestPermission() strictly inside a direct user click handler, right after the user opts into a concrete event (for example, 'Alert me when my health factor drops below 1.2').",
        ],
      },
      {
        type: "heading",
        text: "Minimal Service Worker + VAPID subscribe flow",
      },
      {
        type: "paragraph",
        text: "Keep the Service Worker tiny so it never interferes with normal page loads. Handle push to display the notification and notificationclick to focus an existing tab or open the exact deep link:",
      },
      {
        type: "code",
        language: "js",
        code: `// public/sw.js
self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(payload.title || "Update", {
      body: payload.body || "",
      icon: "/web-app-manifest-192x192.png",
      badge: "/icon.png",
      tag: payload.tag,
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = new URL(
    event.notification.data?.url || "/",
    self.location.origin,
  ).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url === targetUrl && "focus" in client) {
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});`,
      },
      {
        type: "paragraph",
        text: "On the client, register the worker, request permission on click, subscribe with your public VAPID key, and store the resulting endpoint and keys on your backend:",
      },
      {
        type: "code",
        language: "ts",
        code: `function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

export async function subscribeWebPush(vapidPublicKey: string) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { ok: false as const, reason: "unsupported" };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false as const, reason: permission };
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    }));

  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) {
    return { ok: false as const, reason: "server-error", status: response.status };
  }

  return { ok: true as const, subscription };
}`,
      },
      {
        type: "heading",
        text: "Why Liquidium pairs in-app alerts with Telegram and email",
      },
      {
        type: "paragraph",
        text: "Even with a solid Web Push pipeline, you should never rely on browser push alone for financial or deadline-critical alerts. Users switch devices, clear Safari website data (which silently invalidates push endpoints), or never add the site to their iOS Home Screen.",
      },
      {
        type: "list",
        items: [
          "On Liquidium.fi and Liquidium.WTF, we pair an in-app notification inbox with verified Telegram bot linking (via a one-time code) and email alerts so critical liquidation and loan-repayment messages always land.",
          "Always handle HTTP 404 and 410 Gone responses from push gateways (Apple APNs / FCM / Mozilla) by pruning stale subscriptions immediately on the server.",
          "Include a stable notification tag (such as loan-health:<id>) so repeated alerts update the existing notification in place instead of spamming five identical banners.",
          "Never attach a fetch listener to your Service Worker if you only need push; an empty fetch handler adds startup overhead to every navigation for zero benefit.",
        ],
      },
    ],
  },
  {
    slug: "mobile-web-lag-hidden-frame-thieves",
    title:
      "Why your mobile web app feels laggy even with good Lighthouse scores",
    description:
      "Hidden main-thread frame thieves that make mobile web apps feel sluggish on real phones: animated grain canvases, background SVG blur filters, cold React.lazy chunks, and eager wallet SDKs.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "5 min read",
    tags: ["performance", "mobile", "react", "web"],
    content: [
      {
        type: "paragraph",
        text: "A site can score 95+ in Lighthouse and still feel sluggish when you tap buttons on an iPhone. Lighthouse measures initial load cleanly, then stops watching right when your background loops and lazy-loaded modals start fighting every user gesture.",
      },
      {
        type: "paragraph",
        text: "We just tracked down and fixed a batch of these exact issues on robin.build, alongside bigger production performance passes on Liquidium.fi and Liquidium.WTF.",
      },
      {
        type: "heading",
        text: "1. Animated film grain canvases burning 3 million pixels per frame",
      },
      {
        type: "paragraph",
        text: "robin.build had a subtle full-screen noise overlay that looked harmless. Under the hood, it ran a requestAnimationFrame loop that generated 62,500 random pixel values and redrew a full devicePixelRatio canvas 15 times every second, and never even cancelled its animation frame on unmount.",
      },
      {
        type: "paragraph",
        text: "On a 3x Retina iPhone, that is roughly 3 million pixels repainted on the CPU 15 times a second forever. Generating one 180x180 noise tile once on mount and drawing it statically (capped at 1.5x DPR, redrawn only on debounced resize) looks identical and drops idle CPU usage to zero.",
      },
      {
        type: "heading",
        text: "2. Always-on SVG filters behind open windows",
      },
      {
        type: "paragraph",
        text: "The desktop greeting text on robin.build uses a CSS blur plus an SVG feColorMatrix threshold filter updated on every animation frame. Previously it kept running at 60fps even when a full-screen Blog or Calculator window completely covered it, and even when the browser tab was in the background.",
      },
      {
        type: "paragraph",
        text: "Pause decorative loops whenever an overlay covers them, whenever document.hidden is true, and whenever prefers-reduced-motion: reduce is active.",
      },
      {
        type: "heading",
        text: "3. Cold React.lazy chunks on first tap",
      },
      {
        type: "paragraph",
        text: "Code splitting keeps initial bundles small, but lazy loading an app window or dialog without preloading makes the very first tap stall on a network round-trip. That turns a 16ms UI transition into a noticeable 300ms freeze on mobile connections.",
      },
      {
        type: "code",
        language: "tsx",
        code: `const loadBlogApp = () => import("@/components/os/apps/BlogApp");
const loadNotesApp = () => import("@/components/os/apps/NotesApp");
const BlogApp = lazy(loadBlogApp);
const NotesApp = lazy(loadNotesApp);

// Warm small core chunks once the initial screen is idle
useEffect(() => {
  const preload = () => {
    void loadBlogApp();
  };
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(preload);
    return () => window.cancelIdleCallback(id);
  }
  const timer = window.setTimeout(preload, 150);
  return () => window.clearTimeout(timer);
}, []);

// Warm heavy chunks (like a rich-text editor) on pointerdown/hover,
// gaining ~80-150ms head start before click fires
<button onPointerDown={() => void loadNotesApp()} onPointerEnter={() => void loadNotesApp()}>
  Notes
</button>`,
      },
      {
        type: "paragraph",
        text: "We used the exact same split on Liquidium.WTF (PR #1340): idle-preload the lightweight collection dialog that users click first, keep heavier borrow modals on demand, and match every lazy skeleton's exact pixel height so nothing jumps when the chunk arrives. On Liquidium.fi (PR #927), deferring heavy wallet SDKs off the critical path while streaming the SSR shell cut first-render work dramatically.",
      },
      {
        type: "heading",
        text: "4. Mobile scroll traps and touch-action",
      },
      {
        type: "list",
        items: [
          "Set touch-action: manipulation and -webkit-tap-highlight-color: transparent on buttons, links, and menu items so mobile browsers never hesitate for double-tap zoom.",
          "Disable drag gesture listeners (such as Framer Motion drag) on mobile full-height sheets so vertical scroll gestures do not compete with drag recognition.",
          "Put overscroll-y-contain and touch-pan-y on scrollable panes inside fixed overlays, and never stack a permanent 200px+ sidebar above an article on a phone screen.",
        ],
      },
    ],
  },
  {
    slug: "button-micro-physics-no-flicker",
    title: "Button micro-physics that feel tactile without flickering",
    description:
      "Why spring animations overshoot colors and cause flicker on buttons, how Liquidium builds crisp 0.5px physical key presses and recessed disabled wells, and radial View Transition theme toggles.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "4 min read",
    tags: ["css", "design", "animations", "ui"],
    content: [
      {
        type: "paragraph",
        text: "The fastest way to make a web app feel cheap is slapping bouncy spring animations onto every button. The second fastest way is leaving buttons completely flat with zero press response.",
      },
      {
        type: "paragraph",
        text: "When we reworked our shared button primitive across Liquidium.fi and Liquidium.WTF, we settled on a tiny set of physical rules that feel crisp on both desktop and mobile.",
      },
      {
        type: "heading",
        text: "Why plain ease-out beats springs on buttons",
      },
      {
        type: "paragraph",
        text: "Spring curves are great for sliding a tab pill or dismissing a bottom sheet, where position is the only thing moving. On a button that also transitions background color, border color, and shadow, a spring curve overshoots past 1.0 and snaps back, making the color briefly flash brighter or darker than its target.",
      },
      {
        type: "paragraph",
        text: "A plain 150ms ease-out transition scoped strictly to the properties that change, paired with half a pixel of vertical travel on :active, feels like a real hardware key without ever flickering:",
      },
      {
        type: "code",
        language: "ts",
        code: `const keyPhysics =
  "transition-[translate,box-shadow,background-color,border-color,color] duration-150 ease-out motion-safe:active:translate-y-[0.5px] disabled:translate-y-0";

const wellWhenDisabled =
  "disabled:bg-none disabled:bg-muted disabled:shadow-well";`,
      },
      {
        type: "heading",
        text: "Recessed disabled states and open-trigger states",
      },
      {
        type: "list",
        items: [
          "Raised at rest, pressed on active: primary buttons carry a subtle raised shadow at rest and switch to a tighter pressed shadow on :active while translating 0.5px down.",
          "Recessed well when disabled: instead of only slapping opacity-50 on a disabled CTA (which still looks raised and clickable), drop its gradient and shadow into a flat muted inset well so it visually sits below the surface.",
          "Hold pressed state while a menu is open: for outline buttons that open a Radix dropdown, popover, or drawer, style data-[state=open]:shadow-raised-pressed so the button stays visibly depressed until the menu closes.",
          "Never use transition-all on interactive controls. Listing exact properties keeps layout changes and font loads from accidentally animating.",
        ],
      },
      {
        type: "heading",
        text: "Radial View Transition theme toggles",
      },
      {
        type: "paragraph",
        text: "For state changes that repaint the whole screen (like light/dark mode on robin.build), the native View Transitions API lets you expand the new theme in a circle directly out of the button you tapped without re-animating every individual component:",
      },
      {
        type: "code",
        language: "ts",
        code: `await document.startViewTransition(() => {
  flushSync(() => {
    document.documentElement.classList.toggle("dark");
  });
}).ready;

const { top, left, width, height } = button.getBoundingClientRect();
const x = left + width / 2;
const y = top + height / 2;
const maxRadius = Math.hypot(
  Math.max(x, window.innerWidth - x),
  Math.max(y, window.innerHeight - y),
);

document.documentElement.animate(
  {
    clipPath: [
      \`circle(0px at \${x}px \${y}px)\`,
      \`circle(\${maxRadius}px at \${x}px \${y}px)\`,
    ],
  },
  {
    duration: 500,
    easing: "ease-in-out",
    pseudoElement: "::view-transition-new(root)",
  },
);`,
      },
      {
        type: "paragraph",
        text: "Remember to disable the default cross-fade on ::view-transition-old(root) and ::view-transition-new(root) in CSS (animation: none; mix-blend-mode: normal), and fall back cleanly when document.startViewTransition is unavailable or prefers-reduced-motion is enabled.",
      },
    ],
  },
  {
    slug: "zero-cls-self-hosted-webfonts",
    title:
      "Zero-CLS self-hosted webfonts: WOFF2 splitting and fallback metrics",
    description:
      "How we ship Satoma Sans on robin.build and fungus.build with ~13 KB Latin core WOFF2 files, computed Arial fallback overrides for minimal layout shift, and immutable Cloudflare caching.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "5 min read",
    tags: ["typography", "performance", "css", "web"],
    content: [
      {
        type: "paragraph",
        text: "Loading a webfont from a third-party CDN adds an extra DNS lookup and TLS handshake before the browser can fetch a single glyph. Then, when the font finally swaps in, the whole page jumps because Arial or San Francisco has different character widths and line metrics.",
      },
      {
        type: "paragraph",
        text: "When we built release 0.303 of Satoma Sans for robin.build, fungus.build, and satoma.robin.build, we fixed both the byte cost and the layout jump directly in the build pipeline.",
      },
      {
        type: "heading",
        text: "1. Strip what browsers never use from WOFF2",
      },
      {
        type: "paragraph",
        text: "Desktop TTF files carry PostScript glyph names (only needed by font editors) and full multi-kilobyte license essays inside the name table. Setting post table formatType = 3.0 to drop glyph names and keeping the full SIL OFL 1.1 text in an accompanying OFL.txt file cut Satoma Sans WOFF2 sizes by about 13 percent without changing a single outline or kerning pair.",
      },
      {
        type: "heading",
        text: "2. Split Latin core vs extended Latin with unicode-range",
      },
      {
        type: "paragraph",
        text: "A complete 395-glyph Satoma Sans Regular WOFF2 is ~22 KB. Splitting it with fontTools into a Latin core (~13 KB: ASCII, Western European accents, punctuation, Euro, trademark) and an extended Latin file (~11 KB: Central/Eastern European accents, math symbols) means English pages download only 13 KB per used weight, while browsers automatically fetch the extended half if a page renders a character in that range.",
      },
      {
        type: "paragraph",
        text: "Be honest about the one tradeoff: kerning pairs where one letter lives in the core subset and the neighbor lives in the extended subset cannot kern across separate font files. If your app mixes extended Latin accents heavily in headings, serve the single complete ~22 KB WOFF2 instead.",
      },
      {
        type: "heading",
        text: "3. Compute exact Arial fallback metrics from the font tables",
      },
      {
        type: "paragraph",
        text: "Instead of eyeballing fallback CSS, read the actual hmtx advance widths weighted by English letter frequency and the OS/2 sTypoAscender / sTypoDescender values directly from your font:",
      },
      {
        type: "code",
        language: "python",
        code: `em = font["head"].unitsPerEm
cmap = font.getBestCmap()
avg_width = (
    sum(font["hmtx"][cmap[ord(c)]][0] * freq for c, freq in LETTER_FREQUENCY.items())
    / sum(LETTER_FREQUENCY.values())
    / em
)
scale = avg_width / ARIAL_AVG_WIDTH
os2 = font["OS/2"]
pct = lambda value: f"{value / em / scale * 100:.2f}%"

# Emits exact CSS metric overrides:
# size-adjust: {scale * 100:.2f}%
# ascent-override: {pct(os2.sTypoAscender)}
# descent-override: {pct(-os2.sTypoDescender)}`,
      },
      {
        type: "paragraph",
        text: "That generates a metric-matched fallback face in your bundled CSS so headlines and body paragraphs stay nearly identical in width and line height before the WOFF2 finishes swapping:",
      },
      {
        type: "code",
        language: "css",
        code: `@font-face {
  font-family: "Satoma Sans Fallback";
  src: local("Arial"), local("ArialMT");
  font-weight: 100 500;
  size-adjust: 95.79%;
  ascent-override: 99.17%;
  descent-override: 26.10%;
  line-gap-override: 0%;
}

@font-face {
  font-family: "Satoma Sans";
  src: url("/fonts/satoma-sans-400-latin.woff2?v=0.303") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0020-007E, U+00A0-00FF;
}`,
      },
      {
        type: "heading",
        text: "4. Eliminate the CSS waterfall and cache forever",
      },
      {
        type: "list",
        items: [
          "Put @font-face declarations directly in your main bundled CSS instead of a separate /fonts/font.css request.",
          "Preload only the 1 or 2 files used above the fold (for robin.build, just satoma-sans-400-latin.woff2?v=0.303) with crossorigin='anonymous', matching the CSS URL query string byte for byte so the browser does not download it twice.",
          "Add a version query (?v=0.303) to font URLs and serve /fonts/* with Cache-Control: public, max-age=31536000, immutable in public/_headers. Never mark unversioned font URLs immutable, or upgrades stay trapped in users' caches.",
        ],
      },
      {
        type: "link",
        href: "https://satoma.robin.build",
        label: "Explore Satoma Sans",
      },
    ],
  },
  {
    slug: "static-ast-tests-for-ui-invariants",
    title: "Using static TypeScript AST tests to catch iOS-only UI bugs in CI",
    description:
      "How Liquidium enforces subtle UI invariants (like guaranteed CSS positioning on every <Haptic /> host and banning nested <label>s) in 200ms using the TypeScript compiler API in unit tests.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "5 min read",
    tags: ["typescript", "testing", "ci", "ios", "engineering"],
    content: [
      {
        type: "paragraph",
        text: "Some of the nastiest UI bugs never fail a type check, never fail a desktop Playwright test, and only blow up when someone taps a specific modal on an iPhone.",
      },
      {
        type: "paragraph",
        text: "When we shipped iOS switch-label haptics across Liquidium.fi and Liquidium.WTF, we learned this the hard way. One missing relative class on a button containing <Haptic /> caused an invisible absolute inset-0 label to escape its host and steal every tap inside the surrounding modal. Code review catches most of these, until a refactor three weeks later drops relative from one conditional branch.",
      },
      {
        type: "heading",
        text: "Turn UI rules into a 200ms TypeScript AST test",
      },
      {
        type: "paragraph",
        text: "Instead of writing a custom ESLint plugin or spinning up slow mobile simulators for every component, you already have the TypeScript compiler in node_modules. A single Vitest or Bun test file can parse every .tsx file in your repo in ~200ms and enforce structural JSX invariants:",
      },
      {
        type: "list",
        items: [
          "Every JSX element that renders <Haptic /> directly must guarantee a base positioning token (relative, absolute, fixed, or sticky) across every conditional className branch, with no unguarded static override.",
          "No <Haptic /> may appear anywhere inside a <label> ancestor (nested labels are invalid HTML and break iOS click forwarding).",
          "No <Haptic /> may appear directly inside a <tr> (use positioned <td> cells instead for Safari compatibility).",
          "No duplicate <Haptic /> inside primitives like <Button> that already render <Haptic /> internally, including when composed via asChild.",
        ],
      },
      {
        type: "heading",
        text: "Evaluating conditional Tailwind class expressions statically",
      },
      {
        type: "paragraph",
        text: "Real React components rarely have plain string literals in className. They use cn(...), ternaries, logical && expressions, and shared constants. Model positioning as a tiny two-boolean state ({ pos, canStatic }) and fold sequential arguments and conditional branches algebraically:",
      },
      {
        type: "code",
        language: "ts",
        code: `import ts from "typescript";

const BASE_POS = new Set(["relative", "absolute", "fixed", "sticky"]);

interface PosState {
  // True only when EVERY render path ends with a base position class
  pos: boolean;
  // True if ANY render path emits base "static" without a later position class
  canStatic: boolean;
}

const EMPTY: PosState = { pos: false, canStatic: false };

// Sequential tokens or cn(a, b) arguments: b overrides a
const seqPos = (a: PosState, b: PosState): PosState => ({
  pos: b.pos || (a.pos && !b.canStatic),
  canStatic: b.canStatic || (a.canStatic && !b.pos),
});

// Ternary (cond ? a : b): guaranteed only if BOTH branches guarantee it
const branchPos = (a: PosState, b: PosState): PosState => ({
  pos: a.pos && b.pos,
  canStatic: a.canStatic || b.canStatic,
});

// Optional (cond && a): never guarantees positioning, may emit static
const optPos = (a: PosState): PosState => ({
  pos: false,
  canStatic: a.canStatic,
});

export function evalClassString(text: string): PosState {
  let state = EMPTY;
  for (const token of text.split(/\\s+/)) {
    if (token === "static!") return { pos: false, canStatic: true };
    if (BASE_POS.has(token)) state = { pos: true, canStatic: false };
    else if (token === "static") state = { pos: false, canStatic: true };
  }
  return state;
}`,
      },
      {
        type: "paragraph",
        text: "Walking each file with ts.createSourceFile(..., ts.ScriptKind.TSX) lets you inspect every JsxSelfClosingElement named Haptic, check its parent chain for <label> or <tr>, evaluate the parent's className AST node with seqPos / branchPos / optPos, and fail the test with exact file:line diagnostics.",
      },
      {
        type: "heading",
        text: "Other high-leverage UI invariants worth AST-testing",
      },
      {
        type: "list",
        items: [
          "Ensure every external target='_blank' link carries rel='noopener noreferrer' or routes through a shared safe link helper.",
          "Ban raw localStorage or window accesses inside server-rendered route files.",
          "Ensure every Radix DropdownMenuTrigger with mobile haptics goes through your touch-safe wrapper instead of importing the raw primitive directly.",
          "Keep an explicit unit test on the AST guard itself with failing synthetic TSX fixtures so you know the guard actually catches regressions.",
        ],
      },
      {
        type: "paragraph",
        text: "Once a nasty mobile bug bites you twice, write down the invariant once in a 200ms AST test and never debug that class of bug again.",
      },
    ],
  },
  {
    slug: "satoma-sans-open-source-typeface",
    title: "Satoma Sans: building an open-source geometric typeface",
    description:
      "Satoma Sans is an open-source geometric sans based on Albert Sans, with nine weights, native italics, tighter built-in tracking, and tabular numbers. It is now the primary font on robin.build.",
    publishedAt: "2026-12-10",
    updatedAt: "2026-12-10",
    readingTime: "4 min read",
    tags: ["typography", "design", "open source"],
    content: [
      {
        type: "paragraph",
        text: "You are reading this post in Satoma Sans.",
      },
      {
        type: "paragraph",
        text: "I wanted one geometric sans-serif typeface I could use across my own apps and websites without paying per-domain webfont licenses or fighting awkward spacing in CSS. I tried plenty of open fonts, and most of them were close to what I wanted, with a few details that always bothered me at UI sizes.",
      },
      {
        type: "paragraph",
        text: "So I started modifying Albert Sans, created by Andreas Rasmussen and the Albert Sans Project Authors, under the SIL Open Font License 1.1. Satoma Sans is not a from-scratch typeface. It takes Albert Sans as a solid geometric base and applies a reproducible set of outline, metric, and spacing changes on top.",
      },
      {
        type: "heading",
        text: "What changed from Albert Sans",
      },
      {
        type: "paragraph",
        text: "Most of the edits are small on their own and noticeable once you set a full page of UI text or headings:",
      },
      {
        type: "list",
        items: [
          "Asymmetric one-sided rounding on L, b, d, p, q, k, h, l, and the top of t, paired with rounded ear and spur corners on a, b, d, g, m, n, p, q, r, and u.",
          "Ascenders aligned to the 700-unit cap height across b, d, h, k, l, t (including accented t forms), slashed l, and thorn so mixed-case words share one clean top line.",
          "A new g hook returning to a horizontal terminal, a returning y descender, a diagonal Q tail anchored inside the counter, and slightly opened counters on a, b, d, p, q, and g.",
          "Round i and j dots sized to match the period even in Thin, Extra Light, and Light weights.",
          "Tighter tracking (-0.025em) baked directly into the native glyph advances, spaces, and ligatures, with pair corrections for tight combinations like ty and qu.",
          "Native tabular digits exposed through OpenType tnum, while keeping proportional numbers as the default.",
        ],
      },
      {
        type: "paragraph",
        text: "Baking the tighter tracking into the font file itself saved a lot of repetitive CSS. Instead of remembering to add negative letter-spacing on every heading and button, you leave letter-spacing at 0 and the rhythm works out of the box.",
      },
      {
        type: "heading",
        text: "Nine weights and real italics",
      },
      {
        type: "paragraph",
        text: "The family ships with 18 static styles: nine upright weights from Thin (100) to Black (900) and nine italic companions.",
      },
      {
        type: "paragraph",
        text: "The italics come from Albert Sans's native 11.25-degree italic source. During the build, the generator deskews the italic contours around the x-height midpoint, applies the shared Satoma edits, and restores the original italic angle. Browsers do not have to fake an oblique slant.",
      },
      {
        type: "paragraph",
        text: "I also kept the build pipeline reproducible in Python. Running generate_satoma.py builds every TTF and WOFF2 file directly from the pinned Albert Sans sources and pair-correction tables. A separate audit script uses Pillow, numpy, and uharfbuzz to check ascender heights, compare WOFF2 outlines against TTF, and shape every character pair across all 18 styles.",
      },
      {
        type: "heading",
        text: "Making it fast on the web",
      },
      {
        type: "paragraph",
        text: "In release 0.303, I focused on making the webfonts cheap to ship. Dropping glyph names from the WOFF2 files and keeping the full license text in an accompanying OFL.txt file cut WOFF2 size by about 13 percent, bringing a full Regular style down to roughly 22 KB.",
      },
      {
        type: "paragraph",
        text: "For English-heavy web apps like robin.build and fungus.build, the release also includes satoma-sans-split.css. It splits each style into a ~13 KB Latin core and an extended Latin file that browsers only fetch when a page renders a character from that range. The tradeoff is that kerning pairs crossing the split boundary (such as a core letter next to an extended accented letter) do not apply. When you need full cross-range kerning, satoma-sans.css loads the single complete WOFF2 file instead.",
      },
      {
        type: "paragraph",
        text: "Both stylesheets include a metric-matched Satoma Sans Fallback face mapped to local Arial with adjusted size and ascent/descent overrides to reduce layout shift before the webfont finishes loading.",
      },
      {
        type: "code",
        language: "css",
        code: `body {
  font-family: "Satoma Sans", "Satoma Sans Fallback", sans-serif;
  font-weight: 400;
  letter-spacing: 0;
}

.tabular {
  font-variant-numeric: tabular-nums;
}`,
      },
      {
        type: "heading",
        text: "Current limits and license",
      },
      {
        type: "paragraph",
        text: "Satoma Sans is currently at 0.303 and covers 395 encoded Latin and extended Latin characters, along with standard ligatures, fractions, superscripts, ordinals, and five stylistic sets. It is a static family, so you pick from the nine discrete weights rather than interpolating a variable axis, and it does not include Cyrillic or arbitrary combining-mark coverage.",
      },
      {
        type: "paragraph",
        text: "The fonts, sources, and build scripts are licensed under the SIL Open Font License 1.1. You can use and embed them in personal or commercial projects for free without open-sourcing your app, as long as you keep the copyright and license notice with redistributed font files.",
      },
      {
        type: "paragraph",
        text: "You can test all 18 styles in the interactive specimen or download the release package directly:",
      },
      {
        type: "link",
        href: "https://satoma.robin.build",
        label: "Explore Satoma Sans",
      },
      {
        type: "link",
        href: "https://github.com/robin-liquidium/satoma-sans",
        label: "View the source on GitHub",
      },
    ],
  },
  {
    slug: "building-dayline-macos-menu-bar",
    title: "Building Dayline: Calendar, Linear, and notes in one macOS menu",
    description:
      "Dayline is a lightweight native macOS menu bar app that keeps Google Calendar, Linear issues, and local notes one click away.",
    publishedAt: "2026-07-19",
    updatedAt: "2026-07-19",
    readingTime: "4 min read",
    tags: ["macOS", "SwiftUI", "productivity", "open source"],
    content: [
      {
        type: "paragraph",
        text: "My day was hiding in three different apps.",
      },
      {
        type: "paragraph",
        text: "Meetings lived in Google Calendar. Work lived in Linear. Temporary thoughts, reminders, and things I did not want to forget lived in local notes.",
      },
      {
        type: "paragraph",
        text: "None of those tools was broken. The annoying part was having to keep opening them to answer tiny questions:",
      },
      {
        type: "list",
        items: [
          "What is my next meeting?",
          "Which issue should I be working on?",
          "Where did I write that thing down?",
        ],
      },
      {
        type: "paragraph",
        text: "Opening a full application or another browser tab every time felt ridiculous.",
      },
      {
        type: "paragraph",
        text: "So I built Dayline.",
      },
      {
        type: "heading",
        text: "One quiet place for the whole day",
      },
      {
        type: "paragraph",
        text: "Dayline is a native macOS app that lives entirely in the menu bar.",
      },
      {
        type: "paragraph",
        text: "There is no Dock icon and no dashboard demanding attention. Click the menu-bar item and your day appears. Click away and it disappears.",
      },
      {
        type: "paragraph",
        text: "The calendar section shows the remaining timed events for today, with tomorrow available when I want a head start. The current meeting stays visible until it is actually finished, while the next event and its countdown can sit directly in the menu bar.",
      },
      {
        type: "paragraph",
        text: "Linear issues live directly underneath. I can see assigned work, create an issue, copy its URL, change its status, or adjust its priority without opening Linear. The common actions have configurable keyboard shortcuts, because reaching for the mouse every time defeats the point.",
      },
      {
        type: "paragraph",
        text: "The final section is deliberately boring: plain local notes. The first line becomes the title, everything stays on this Mac, and capturing something takes seconds.",
      },
      {
        type: "paragraph",
        text: "That is the whole product. Calendar, work, and notes—one click away.",
      },
      {
        type: "heading",
        text: "Smallness was a design constraint",
      },
      {
        type: "paragraph",
        text: "Dayline could easily have turned into another productivity dashboard.",
      },
      {
        type: "paragraph",
        text: "I did not want that.",
      },
      {
        type: "paragraph",
        text: "The useful part is not having more information. It is removing the repeated context switch between the tools I already use.",
      },
      {
        type: "paragraph",
        text: "That shaped nearly every decision:",
      },
      {
        type: "list",
        items: [
          "Menu-bar only",
          "Native SwiftUI",
          "Fast background refresh",
          "Launch at login",
          "Keyboard-first issue actions",
          "Configurable ordering",
          "No account system",
          "No analytics or tracking",
        ],
      },
      {
        type: "paragraph",
        text: "A good utility should disappear when you are not using it. Dayline should feel like part of macOS, not another service asking to become the centre of your life.",
      },
      {
        type: "heading",
        text: "Direct and private",
      },
      {
        type: "paragraph",
        text: "Dayline has no backend.",
      },
      {
        type: "paragraph",
        text: "Your Mac connects directly to Google Calendar and Linear over HTTPS using OAuth 2.0 with PKCE. Tokens are stored in the macOS Keychain. Notes stay on disk.",
      },
      {
        type: "paragraph",
        text: "There is no Dayline server sitting between you and those services. There is no separate Dayline account, advertising system, or analytics SDK quietly recording how you use the app.",
      },
      {
        type: "paragraph",
        text: "I wanted the privacy model to fit into one paragraph without bullshit.",
      },
      {
        type: "heading",
        text: "Building it natively",
      },
      {
        type: "paragraph",
        text: "Dayline is built with SwiftUI and Swift Package Manager.",
      },
      {
        type: "paragraph",
        text: "Going native mattered because this app spends most of its life waiting quietly in the menu bar. It should launch quickly, use almost no resources in the background, and behave like a proper macOS utility.",
      },
      {
        type: "paragraph",
        text: "The small surface also forced useful discipline. Every row, action, shortcut, and setting had to justify its space. If something required turning the menu into a miniature desktop app, it probably did not belong there.",
      },
      {
        type: "paragraph",
        text: "The result is a surprisingly capable app that still feels small.",
      },
      {
        type: "heading",
        text: "Free and open source",
      },
      {
        type: "paragraph",
        text: "Dayline is free and open source.",
      },
      {
        type: "paragraph",
        text: "You can inspect the code, build it yourself, or download the signed and notarized release. It currently requires macOS 26 or newer.",
      },
      {
        type: "paragraph",
        text: "If your day also lives somewhere between Calendar, Linear, and scattered notes, give it a try:",
      },
      {
        type: "link",
        href: "https://dayline.robin.build",
        label: "Visit Dayline",
      },
      {
        type: "link",
        href: "https://github.com/robin-liquidium/dayline",
        label: "View the source on GitHub",
      },
    ],
  },
  {
    slug: "fix-codex-cli-colors-ssh-ghostty",
    title: "Fixing Codex CLI colors over SSH in Ghostty",
    description:
      "Codex CLI looked flat over SSH from Ghostty because the Ubuntu devbox did not know xterm-ghostty, and the shell environment was disabling color. This is the setup I use and the fix that made the Codex textbox background render correctly again.",
    publishedAt: "2026-05-19",
    updatedAt: "2026-05-19",
    readingTime: "6 min read",
    tags: ["development", "codex", "ssh"],
    content: [
      {
        type: "paragraph",
        text: "I run most of my coding setup on machines that are not in my backpack.",
      },
      {
        type: "paragraph",
        text: "My daily machine is a MacBook. I travel with it, work from random places, and spend a lot of time unplugged from power. My IP address changes all the time. Some days I am on hotel Wi-Fi, some days I am tethered to my phone, and some days I want to check something from the phone itself without opening the laptop at all.",
      },
      {
        type: "paragraph",
        text: "So I keep the real work somewhere else.",
      },
      {
        type: "paragraph",
        text: "At a fixed place I have a small Ubuntu devbox. I also use a VPS for the same kind of work. Both sit on Tailscale. My laptop and phone connect into that private network, and I SSH into whichever box has the context I need. Codex runs there, not on the device in my hands.",
      },
      {
        type: "paragraph",
        text: "This setup is boring in the best way. My laptop stays cool. Battery lasts longer. My phone can become a thin client when I need it. Long-running sessions do not die because I closed the lid or changed networks. I can leave a Codex session open on the devbox, come back later from a different device, and keep going.",
      },
      {
        type: "paragraph",
        text: "The annoying part was cosmetic, but it was annoying enough to fix.",
      },
      {
        type: "paragraph",
        text: "Codex CLI did not look right over SSH from Ghostty. The app worked, but the styling was off. The most obvious missing piece was the grey background behind the input textbox. Locally, Codex has a nice TUI with shaded areas and clear visual separation. Over SSH, my prompt area looked flat. It was usable, but the whole interface felt half-rendered.",
      },
      {
        type: "paragraph",
        text: "I first blamed Tailscale SSH because that is how I usually connect. Then I tried regular SSH and saw the same thing. That ruled out Tailscale. The problem sat somewhere between Ghostty, SSH, Ubuntu, and Codex's terminal rendering.",
      },
      {
        type: "heading",
        text: "The setup",
      },
      {
        type: "paragraph",
        text: "The client side:",
      },
      {
        type: "list",
        items: [
          "macOS",
          "Ghostty as the terminal",
          "SSH or Tailscale SSH into remote machines",
        ],
      },
      {
        type: "paragraph",
        text: "The server side:",
      },
      {
        type: "list",
        items: [
          "Ubuntu devbox at a fixed place",
          "Ubuntu VPS with the same issue",
          "Codex CLI installed on the remote machine",
          "Bash as the interactive shell",
        ],
      },
      {
        type: "paragraph",
        text: "Ghostty sets TERM=xterm-ghostty. That is the right value. The catch is that the remote machine also needs to know what xterm-ghostty means.",
      },
      {
        type: "paragraph",
        text: "Terminal apps read TERM as more than a label. They ask the system's terminfo database what the terminal can do. Colors, background color erase, cursor movement, alternate screen behavior, keyboard handling, mouse support: a lot of that comes from terminfo.",
      },
      {
        type: "paragraph",
        text: "On my Ubuntu box, this failed:",
      },
      {
        type: "code",
        language: "bash",
        code: "infocmp xterm-ghostty",
      },
      {
        type: "paragraph",
        text: "The output was:",
      },
      {
        type: "code",
        language: "text",
        code: "infocmp: couldn't open terminfo file /usr/share/terminfo/x/xterm-ghostty",
      },
      {
        type: "paragraph",
        text: 'That was the first real clue. Ghostty was telling the remote machine "I am xterm-ghostty", and Ubuntu was replying "never heard of it."',
      },
      {
        type: "heading",
        text: "The first fix: install Ghostty terminfo",
      },
      {
        type: "paragraph",
        text: "Ghostty documents this exact SSH problem. Newer terminal emulators often ship their own TERM value before every remote system has that entry in its terminfo database.",
      },
      {
        type: "paragraph",
        text: "The usual fix is to copy the Ghostty terminfo entry to the remote host:",
      },
      {
        type: "code",
        language: "bash",
        code: "infocmp -x xterm-ghostty | ssh user@host -- tic -x -",
      },
      {
        type: "paragraph",
        text: "That works when your local machine has the terminfo source available through infocmp. In my case, I was already inside the Ubuntu box while debugging, so I installed the compiled entry on the remote machine instead.",
      },
      {
        type: "paragraph",
        text: "Ubuntu 24.04 did not have xterm-ghostty, even after installing the extended ncurses package:",
      },
      {
        type: "code",
        language: "bash",
        code: "sudo apt-get install -y ncurses-term\ninfocmp xterm-ghostty",
      },
      {
        type: "paragraph",
        text: "Still missing.",
      },
      {
        type: "paragraph",
        text: "I pulled a packaged ghostty-terminfo entry and installed the compiled file into my user terminfo directory:",
      },
      {
        type: "code",
        language: "bash",
        code: "mkdir -p ~/.terminfo/x\ninstall -m 0644 xterm-ghostty ~/.terminfo/x/xterm-ghostty",
      },
      {
        type: "paragraph",
        text: "After that:",
      },
      {
        type: "code",
        language: "bash",
        code: "infocmp xterm-ghostty >/dev/null && echo terminfo-ok\ntput colors",
      },
      {
        type: "paragraph",
        text: "Returned:",
      },
      {
        type: "code",
        language: "text",
        code: "terminfo-ok\n256",
      },
      {
        type: "paragraph",
        text: "That fixed the remote terminal capability lookup. But Codex still did not look quite right.",
      },
      {
        type: "heading",
        text: "The second fix: clean up the SSH environment",
      },
      {
        type: "paragraph",
        text: "The next clue came from printing the color-related environment:",
      },
      {
        type: "code",
        language: "bash",
        code: 'echo "$TERM"\necho "$COLORTERM"\necho "$TERM_PROGRAM"\necho "$NO_COLOR"',
      },
      {
        type: "paragraph",
        text: "I had:",
      },
      {
        type: "code",
        language: "text",
        code: "xterm-ghostty\n\n\n1",
      },
      {
        type: "paragraph",
        text: "TERM was correct. COLORTERM and TERM_PROGRAM were empty. Worse, NO_COLOR=1 was set.",
      },
      {
        type: "paragraph",
        text: "NO_COLOR is not a vague preference. It is a convention that tells command-line programs to disable ANSI color output. If a TUI respects it, backgrounds and styling can disappear. That matched what I saw in Codex.",
      },
      {
        type: "paragraph",
        text: "For Ghostty SSH sessions, I wanted three things:",
      },
      {
        type: "list",
        items: [
          "keep TERM=xterm-ghostty",
          "set COLORTERM=truecolor",
          "unset NO_COLOR",
        ],
      },
      {
        type: "paragraph",
        text: "I added this near the top of ~/.bashrc, after the interactive-shell check:",
      },
      {
        type: "code",
        language: "bash",
        code: `# Ghostty over SSH: make color capability explicit for TUI apps such as Codex.
if [ "\${TERM:-}" = "xterm-ghostty" ]; then
    export COLORTERM="\${COLORTERM:-truecolor}"
    export TERM_PROGRAM="\${TERM_PROGRAM:-ghostty}"
    unset NO_COLOR
fi`,
      },
      {
        type: "paragraph",
        text: "Then I opened a fresh SSH session and checked:",
      },
      {
        type: "code",
        language: "bash",
        code: `echo "$TERM $COLORTERM $TERM_PROGRAM \${NO_COLOR-unset}"
infocmp xterm-ghostty >/dev/null && echo terminfo-ok
tput colors`,
      },
      {
        type: "paragraph",
        text: "Expected output:",
      },
      {
        type: "code",
        language: "text",
        code: "xterm-ghostty truecolor ghostty unset\nterminfo-ok\n256",
      },
      {
        type: "paragraph",
        text: "After that, Codex rendered correctly. The grey textbox background came back.",
      },
      {
        type: "heading",
        text: "The short version",
      },
      {
        type: "paragraph",
        text: "If Codex CLI looks flat or colorless over SSH from Ghostty, check these on the remote machine:",
      },
      {
        type: "code",
        language: "bash",
        code: 'echo "$TERM"\necho "$COLORTERM"\necho "$TERM_PROGRAM"\necho "$NO_COLOR"\ninfocmp xterm-ghostty >/dev/null && echo terminfo-ok\ntput colors',
      },
      {
        type: "paragraph",
        text: "You want:",
      },
      {
        type: "code",
        language: "text",
        code: "TERM=xterm-ghostty\nCOLORTERM=truecolor\nTERM_PROGRAM=ghostty\nNO_COLOR unset\ntput colors -> 256",
      },
      {
        type: "paragraph",
        text: "Install terminfo if infocmp fails:",
      },
      {
        type: "code",
        language: "bash",
        code: "infocmp -x xterm-ghostty | ssh user@host -- tic -x -",
      },
      {
        type: "paragraph",
        text: "If you cannot do that, use the downgrade path:",
      },
      {
        type: "code",
        language: "bash",
        code: "TERM=xterm-256color codex",
      },
      {
        type: "paragraph",
        text: "That avoids the unknown terminal type, but you lose the Ghostty-specific entry. I would rather fix terminfo once and keep the terminal honest.",
      },
      {
        type: "heading",
        text: "Why this matters to me",
      },
      {
        type: "paragraph",
        text: "I know this sounds like a small thing. The app worked before. I could still type prompts, read diffs, and run commands.",
      },
      {
        type: "paragraph",
        text: "But I spend hours in Codex now. The TUI is part of the workspace. When the input area loses its background, the interface becomes harder to scan. It feels like the terminal is lying about the state of the app. Tiny visual bugs become friction when you stare at them all day.",
      },
      {
        type: "paragraph",
        text: "The whole point of my devbox setup is that my laptop and phone stay light. I want my devices to act like windows into the same remote workspace, not like machines carrying the whole environment around. SSH should feel local enough that I forget about it.",
      },
      {
        type: "paragraph",
        text: "For Codex in Ghostty, that meant teaching Ubuntu what Ghostty is and making sure the shell was not telling Codex to turn colors off.",
      },
      {
        type: "paragraph",
        text: "Once both were fixed, the setup felt like it should have from the start.",
      },
      {
        type: "heading",
        text: "Links",
      },
      {
        type: "list",
        items: [
          "Ghostty terminfo docs: https://ghostty.org/docs/help/terminfo",
          "Ghostty shell integration docs: https://ghostty.org/docs/features/shell-integration",
          "NO_COLOR convention: https://no-color.org/",
        ],
      },
    ],
  },
];

export const getBlogPosts = (): BlogPost[] =>
  [...BLOG_POSTS].sort(
    (postA, postB) =>
      new Date(postB.publishedAt).getTime() -
      new Date(postA.publishedAt).getTime(),
  );

export const getBlogPostBySlug = (slug: string): BlogPost | undefined =>
  BLOG_POSTS.find((post) => post.slug === slug);

export const getBlogPostUrl = (slug: string): string =>
  `${SITE_URL}/blog/${slug}`;
