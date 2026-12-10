"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import * as React from "react";
import { Haptic } from "@/components/ui/haptic";
import { cn } from "@/lib/utils";

interface DockProps {
  className?: string;
  items: DockItem[];
  compact?: boolean;
}

/** Describes one launchable action in the desktop dock and mobile tab bar. */
export interface DockItem {
  icon: LucideIcon;
  label: string;
  mobileLabel?: string;
  ariaLabel?: string;
  active?: boolean;
  isOpen?: boolean;
  onClick?: () => void;
  onPrefetch?: () => void;
}

interface DockIconButtonProps extends DockItem {
  className?: string;
  compact?: boolean;
}

// Stacked progressive blur layers from Liquidium's MobileTabBar so the bottom
// edge frost dissolves smoothly with no visible border line.
const GLASS_EDGE_LAYERS = [
  "backdrop-blur-[4px] [mask-image:linear-gradient(to_top,black_0%,black_70%,transparent_100%)]",
  "backdrop-blur-[10px] [mask-image:linear-gradient(to_top,black_0%,black_55%,transparent_85%)]",
  "backdrop-blur-xl backdrop-saturate-150 [mask-image:linear-gradient(to_top,black_0%,black_40%,transparent_70%)]",
];

const DockIconButton = React.forwardRef<HTMLButtonElement, DockIconButtonProps>(
  (
    {
      icon: Icon,
      label,
      mobileLabel,
      ariaLabel,
      active = false,
      isOpen = false,
      onClick,
      onPrefetch,
      className,
    },
    ref,
  ) => {
    const displayLabel = mobileLabel ?? label;

    return (
      <button
        type="button"
        aria-label={ariaLabel ?? label}
        aria-pressed={active || undefined}
        ref={ref}
        onClick={onClick}
        onPointerDown={onPrefetch}
        onPointerEnter={onPrefetch}
        className={cn(
          "group relative flex h-14 min-w-0 flex-1 touch-manipulation select-none flex-col items-center justify-center gap-1 rounded-full text-[10px] font-medium transition-[color,transform,background-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:active:scale-95",
          "sm:h-10 sm:w-10 sm:flex-none sm:gap-0 sm:rounded-xl sm:hover:bg-secondary",
          active
            ? "text-foreground"
            : "text-muted-foreground hover:text-foreground",
          className,
        )}
      >
        {active ? (
          <motion.span
            aria-hidden="true"
            layoutId="dock-active-pill"
            initial={false}
            transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
            className="pointer-events-none absolute inset-0 rounded-full bg-foreground/10 sm:rounded-xl"
          />
        ) : null}
        <Icon className="relative h-5 w-5 shrink-0" />
        <span
          className={cn(
            "relative max-w-full truncate px-0.5 leading-none",
            "sm:pointer-events-none sm:absolute sm:-top-9 sm:left-1/2 sm:max-w-none sm:-translate-x-1/2 sm:rounded-md sm:border sm:border-border/80 sm:bg-popover sm:px-2 sm:py-1 sm:text-xs sm:text-popover-foreground sm:opacity-0 sm:shadow-sm sm:transition-opacity sm:group-hover:opacity-100",
          )}
        >
          <span className="sm:hidden">{displayLabel}</span>
          <span className="hidden sm:inline">{label}</span>
        </span>
        {isOpen ? (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute bottom-0.5 h-1 w-1 rounded-full bg-foreground/70",
              active ? "hidden sm:block" : "block",
            )}
          />
        ) : null}
        <Haptic kind="selection" />
      </button>
    );
  },
);
DockIconButton.displayName = "DockIconButton";

const Dock = React.forwardRef<HTMLElement, DockProps>(
  ({ items, className, compact = false }, ref) => {
    return (
      <nav
        ref={ref}
        aria-label="Taskbar"
        className={cn(
          "pointer-events-none relative w-full pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.5625rem,env(safe-area-inset-bottom))]",
          "sm:w-auto sm:px-0 sm:pb-2",
          className,
        )}
      >
        {/* Progressive glass frost at the bottom viewport edge on mobile */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-24 sm:hidden"
        >
          {GLASS_EDGE_LAYERS.map((layer) => (
            <div key={layer} className={cn("absolute inset-0", layer)} />
          ))}
          <div className="absolute inset-0 bg-gradient-to-t from-background/60 to-background/0" />
        </div>

        <div
          className={cn(
            "pointer-events-auto mx-auto flex w-full max-w-md items-center gap-1 rounded-full border border-border/50 bg-popover/70 p-1.5 shadow-lg backdrop-blur-xl backdrop-saturate-150 dark:bg-popover/55",
            "sm:w-auto sm:max-w-none sm:gap-1 sm:rounded-2xl sm:border-border sm:bg-background/90 sm:p-1.5",
          )}
        >
          {items.map((item) => (
            <DockIconButton key={item.label} {...item} compact={compact} />
          ))}
        </div>
      </nav>
    );
  },
);
Dock.displayName = "Dock";

export { Dock };
