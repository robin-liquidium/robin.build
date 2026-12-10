"use client";

import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { clampMenuPosition, type Point } from "@/lib/desktop-selection";
import { Haptic } from "@/components/ui/haptic";
import { cn } from "@/lib/utils";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

export type ContextMenuEntry =
  | ContextMenuItem
  | {
      id: string;
      type: "separator";
    };

interface DesktopContextMenuProps {
  ariaLabel: string;
  position: Point;
  entries: readonly ContextMenuEntry[];
  onClose: () => void;
}

const DEFAULT_MENU_SIZE = { width: 224, height: 260 };

/** Checks whether a menu entry is a visual separator rather than an actionable item. */
function isSeparator(
  entry: ContextMenuEntry,
): entry is { id: string; type: "separator" } {
  return "type" in entry && entry.type === "separator";
}

/** Floating desktop context menu with viewport clamping and keyboard navigation. */
export function DesktopContextMenu({
  ariaLabel,
  position,
  entries,
  onClose,
}: DesktopContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<Point>(() =>
    clampMenuPosition(position, DEFAULT_MENU_SIZE, {
      width: window.innerWidth,
      height: window.innerHeight,
    }),
  );

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const width = rect.width || DEFAULT_MENU_SIZE.width;
    const height = rect.height || DEFAULT_MENU_SIZE.height;
    setCoords(
      clampMenuPosition(
        position,
        { width, height },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [position]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        menuRef.current.contains(event.target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      );
      if (!items || items.length === 0) return;

      event.preventDefault();
      const currentIndex = Array.from(items).findIndex(
        (item) => item === document.activeElement,
      );
      const step = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        currentIndex === -1
          ? step === 1
            ? 0
            : items.length - 1
          : (currentIndex + step + items.length) % items.length;
      items[nextIndex]?.focus();
    };

    const handleViewportDismiss = () => onClose();

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportDismiss);
    window.addEventListener("blur", handleViewportDismiss);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleViewportDismiss);
      window.removeEventListener("blur", handleViewportDismiss);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={ariaLabel}
      data-desktop-interactive="true"
      data-desktop-context-menu="true"
      style={{ left: coords.x, top: coords.y }}
      onContextMenu={(event) => event.preventDefault()}
      className={cn(
        "fixed z-[100] max-h-[calc(100dvh-16px)] min-w-[216px] overflow-y-auto rounded-xl border border-border/90 bg-popover/95 p-1 text-popover-foreground shadow-xl backdrop-blur-md",
        "animate-in fade-in-0 zoom-in-95 duration-100",
      )}
    >
      {entries.map((entry) => {
        if (isSeparator(entry)) {
          return (
            <div
              key={entry.id}
              role="separator"
              className="my-1 h-px bg-border/80"
            />
          );
        }

        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onClick={() => {
              onClose();
              entry.onSelect();
            }}
            className={cn(
              "relative flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
              "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground focus:outline-none",
              "disabled:pointer-events-none disabled:opacity-45",
            )}
          >
            {entry.icon ? (
              <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center text-muted-foreground">
                {entry.icon}
              </span>
            ) : null}
            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
            {entry.shortcut ? (
              <span className="ml-3 shrink-0 font-mono text-[10px] text-muted-foreground">
                {entry.shortcut}
              </span>
            ) : null}
            <Haptic kind="selection" silent={entry.disabled} />
          </button>
        );
      })}
    </div>
  );
}
