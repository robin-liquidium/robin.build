"use client";

import {
  ArrowDownAZ,
  ArrowUpRight,
  ArrowUpZA,
  BookOpenText,
  Calculator,
  CheckSquare,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Folder,
  Info,
  Maximize2,
  Minimize2,
  Moon,
  RotateCcw,
  StickyNote,
  SunDim,
  X,
} from "lucide-react";
import {
  lazy,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { MorphingText } from "@/components/magicui/morphing-text";
import { AppWindow } from "@/components/os/AppWindow";
import {
  type ContextMenuEntry,
  DesktopContextMenu,
} from "@/components/os/DesktopContextMenu";
import StatusBar from "@/components/os/StatusBar";
import { Dock } from "@/components/ui/dock";
import { Haptic } from "@/components/ui/haptic";
import {
  type DesktopSortOrder,
  hasExceededDragThreshold,
  normalizeSelectionRect,
  type Point,
  type Rect,
  rectsIntersect,
  sortDesktopItems,
} from "@/lib/desktop-selection";
import {
  DESKTOP_README_CONTENT,
  DESKTOP_README_FILE_NAME,
  getShortcutIconSrc,
  PROJECT_WEB_SHORTCUTS,
} from "@/lib/desktop-shortcuts";
import { haptic } from "@/lib/haptics";
import { FEATURED_PROJECTS } from "@/lib/site";
import { cn } from "@/lib/utils";

const loadBrowserApp = () => import("@/components/os/apps/BrowserApp");
const loadCalculatorApp = () => import("@/components/os/apps/CalculatorApp");
const loadBlogApp = () => import("@/components/os/apps/BlogApp");
const loadFilesApp = async () => {
  const module = await import("@/components/os/apps/FilesApp");
  return { default: module.FilesApp };
};
const loadImageViewerApp = () => import("@/components/os/apps/ImageViewerApp");
const loadNotesApp = () => import("@/components/os/apps/NotesApp");
const loadSnakeApp = () => import("@/components/os/apps/SnakeApp");
const loadTextReaderApp = () => import("@/components/os/apps/TextReaderApp");

/** Swallows best-effort chunk prefetch failures without masking React.lazy errors. */
function prefetchApp(loader: () => Promise<unknown>): void {
  void loader().catch(() => {});
}

const BrowserApp = lazy(loadBrowserApp);
const CalculatorApp = lazy(loadCalculatorApp);
const BlogApp = lazy(loadBlogApp);
const FilesApp = lazy(loadFilesApp);
const ImageViewerApp = lazy(loadImageViewerApp);
const NotesApp = lazy(loadNotesApp);
const SnakeApp = lazy(loadSnakeApp);
const TextReaderApp = lazy(loadTextReaderApp);
/** Name shown when the desktop opens without the terminal boot flow. */
const DEFAULT_DESKTOP_NAME = "guest";

interface DesktopProps {
  className?: string;
  initialApp?: "blog";
  initialBlogSlug?: string;
  name?: string;
}

interface DesktopItem {
  id: string;
  label: string;
  ariaLabel: string;
  kind: "app" | "file" | "link";
  description: string;
  href?: string;
  host?: string;
  icon: ReactNode;
  open: () => void;
  prefetch?: () => void;
}

type ContextMenuState =
  | { kind: "desktop"; position: Point }
  | { kind: "item"; itemId: string; position: Point }
  | null;

interface DesktopShortcutButtonProps {
  id: string;
  label: string;
  ariaLabel: string;
  icon: ReactNode;
  selected: boolean;
  buttonRef: (node: HTMLButtonElement | null) => void;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onFocus?: () => void;
  onPrefetch?: () => void;
}

/** Copies text to the clipboard with a silent fallback when blocked. */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Shared desktop shortcut tile so all shortcuts use one visual language. */
function DesktopShortcutButton({
  id,
  label,
  ariaLabel,
  icon,
  selected,
  buttonRef,
  onClick,
  onContextMenu,
  onFocus,
  onPrefetch,
}: DesktopShortcutButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-desktop-interactive="true"
      data-desktop-icon-id={id}
      data-selected={selected ? "true" : "false"}
      aria-pressed={selected}
      className={cn(
        "group relative flex w-20 touch-manipulation flex-col items-center gap-1.5 rounded-md p-1.5 sm:w-28 sm:gap-2 sm:p-2",
        "transition-[background-color,transform] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:active:scale-95",
        selected
          ? "bg-foreground/12 ring-1 ring-foreground/25 hover:bg-foreground/15 dark:bg-foreground/15 dark:ring-foreground/30"
          : "hover:bg-foreground/5",
      )}
      aria-label={ariaLabel}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onFocus={onFocus}
      onPointerDown={onPrefetch}
      onPointerEnter={onPrefetch}
    >
      <div
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-md sm:h-12 sm:w-12",
          "text-foreground transition-colors",
          selected
            ? "bg-foreground/15"
            : "bg-foreground/5 group-hover:bg-foreground/10",
        )}
      >
        {icon}
      </div>
      <span
        className={cn(
          "rounded px-1 text-center text-[11px] leading-3.5 text-foreground/90 sm:text-xs sm:leading-4",
          selected && "font-medium text-foreground",
        )}
      >
        {label}
      </span>
      <Haptic />
    </button>
  );
}

/** Keeps window bodies stable while a lazily loaded app chunk arrives. */
function WindowLoading({ label }: { label: string }) {
  return (
    <div className="grid min-h-0 flex-1 place-items-center p-4 text-sm text-muted-foreground">
      Loading {label}...
    </div>
  );
}

export function Desktop({
  className,
  initialApp,
  initialBlogSlug,
  name,
}: DesktopProps) {
  const [filesOpen, setFilesOpen] = useState(false);
  const openFiles = useCallback(() => setFilesOpen(true), []);
  const closeFiles = useCallback(() => setFilesOpen(false), []);
  const [calcOpen, setCalcOpen] = useState(false);
  const openCalc = useCallback(() => setCalcOpen(true), []);
  const closeCalc = useCallback(() => setCalcOpen(false), []);
  const [notesOpen, setNotesOpen] = useState(false);
  const openNotes = useCallback(() => setNotesOpen(true), []);
  const closeNotes = useCallback(() => setNotesOpen(false), []);
  const [blogOpen, setBlogOpen] = useState(initialApp === "blog");
  const openBlog = useCallback(() => setBlogOpen(true), []);
  const closeBlog = useCallback(() => setBlogOpen(false), []);
  const [snakeOpen, setSnakeOpen] = useState(false);
  const openSnake = useCallback(() => setSnakeOpen(true), []);
  const closeSnake = useCallback(() => setSnakeOpen(false), []);
  // Z-order management for windows (declare early so callbacks can depend on it)
  const keyboardSurfaceRef = useRef<"desktop" | "window">(
    initialApp ? "window" : "desktop",
  );
  const [, setZCounter] = useState(20);
  const [zMap, setZMap] = useState<Record<string, number>>({});
  const bringToFront = useCallback((key: string) => {
    keyboardSurfaceRef.current = "window";
    setZCounter((z) => {
      const next = z + 1;
      setZMap((m) => ({ ...m, [key]: next }));
      return next;
    });
  }, []);
  const [browserState, setBrowserState] = useState<{
    open: boolean;
    url: string;
  }>({ open: false, url: "https://robin.build" });
  const openBrowser = useCallback(
    (payload?: { url?: string }) => {
      setBrowserState((previousState) => ({
        open: true,
        url: payload?.url ?? previousState.url,
      }));
      bringToFront("browser");
    },
    [bringToFront],
  );
  const closeBrowser = useCallback(
    () =>
      setBrowserState((previousState) => ({ ...previousState, open: false })),
    [],
  );
  const [textReader, setTextReader] = useState<{
    open: boolean;
    fileName?: string;
    content?: string;
  }>({ open: false });
  const openTextReader = useCallback(
    (payload: { fileName: string; content: string }) => {
      setTextReader({
        open: true,
        fileName: payload.fileName,
        content: payload.content,
      });
      bringToFront("text");
    },
    [bringToFront],
  );
  const closeTextReader = useCallback(() => setTextReader({ open: false }), []);
  const [imageViewer, setImageViewer] = useState<{
    open: boolean;
    fileName?: string;
    src?: string;
  }>({ open: false });
  const openImageViewer = useCallback(
    (payload: { fileName: string; src: string }) => {
      setImageViewer({
        open: true,
        fileName: payload.fileName,
        src: payload.src,
      });
      bringToFront("image");
    },
    [bringToFront],
  );
  const closeImageViewer = useCallback(
    () => setImageViewer({ open: false }),
    [],
  );
  const desktopRef = useRef<HTMLDivElement | null>(null);
  const iconButtonRefs = useRef<Map<string, HTMLButtonElement | null>>(
    new Map(),
  );
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortOrder, setSortOrder] = useState<DesktopSortOrder>("default");
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const showToast = useCallback((message: string) => {
    setStatusToast(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setStatusToast(null);
      toastTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Theme toggle for Dock and context menu
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggleTheme = useCallback(() => {
    try {
      const dark = document.documentElement.classList.toggle("dark");
      setIsDark(dark);
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {
      // Storage can be blocked; the choice still applies for this session.
    }
  }, []);

  // Track fullscreen state for context menu toggle
  const getFullscreenElement = useCallback((): Element | null => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
    };
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };

    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, [getFullscreenElement]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (getFullscreenElement()) {
        const doc = document as Document & {
          webkitExitFullscreen?: () => Promise<void> | void;
        };
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
          return;
        }
        if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        return;
      }

      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (root.requestFullscreen) {
        await root.requestFullscreen();
        return;
      }
      if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      }
    } catch {
      // Ignore when browser policies block fullscreen.
    }
  }, [getFullscreenElement]);

  // Time-aware greeting for background morphing text
  const [greeting, setGreeting] = useState<string>("morning");
  useEffect(() => {
    const compute = () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) return "morning";
      if (hour >= 12 && hour < 18) return "afternoon";
      if (hour >= 18 && hour < 22) return "evening";
      return "night";
    };
    setGreeting(compute());
    const id = setInterval(() => setGreeting(compute()), 60_000);
    return () => clearInterval(id);
  }, []);
  const displayName = name ?? DEFAULT_DESKTOP_NAME;
  const morphingTexts = useMemo(
    () => ["good", greeting, displayName],
    [greeting, displayName],
  );

  useEffect(() => {
    if (filesOpen) bringToFront("files");
  }, [filesOpen, bringToFront]);
  useEffect(() => {
    if (calcOpen) bringToFront("calc");
  }, [calcOpen, bringToFront]);
  useEffect(() => {
    if (notesOpen) bringToFront("notes");
  }, [notesOpen, bringToFront]);
  useEffect(() => {
    if (blogOpen) bringToFront("blog");
  }, [blogOpen, bringToFront]);
  useEffect(() => {
    if (snakeOpen) bringToFront("snake");
  }, [snakeOpen, bringToFront]);

  // Warm lightweight app chunks on idle so first taps on mobile and desktop open immediately.
  useEffect(() => {
    const preloadCoreApps = () => {
      prefetchApp(loadFilesApp);
      prefetchApp(loadCalculatorApp);
      prefetchApp(loadBlogApp);
      prefetchApp(loadBrowserApp);
      prefetchApp(loadTextReaderApp);
      prefetchApp(loadImageViewerApp);
      prefetchApp(loadSnakeApp);
    };
    const idleApi = window as Window & {
      requestIdleCallback?: (callback: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idleApi.requestIdleCallback) {
      const idleId = idleApi.requestIdleCallback(preloadCoreApps);
      return () => idleApi.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(preloadCoreApps, 150);
    return () => window.clearTimeout(timer);
  }, []);

  /** Opens a URL inside the in-OS browser window. */
  const openInBrowser = useCallback(
    (href: string) => {
      openBrowser({ url: href });
    },
    [openBrowser],
  );

  const closeAllWindows = useCallback(() => {
    setFilesOpen(false);
    setCalcOpen(false);
    setNotesOpen(false);
    setBlogOpen(false);
    setSnakeOpen(false);
    setBrowserState((previousState) => ({ ...previousState, open: false }));
    setTextReader({ open: false });
    setImageViewer({ open: false });
  }, []);

  const openWindowCount =
    Number(filesOpen) +
    Number(calcOpen) +
    Number(notesOpen) +
    Number(blogOpen) +
    Number(snakeOpen) +
    Number(browserState.open) +
    Number(textReader.open) +
    Number(imageViewer.open);

  const activeWindowKey = useMemo(() => {
    const openKeys: Array<{ key: string; open: boolean }> = [
      { key: "browser", open: browserState.open },
      { key: "files", open: filesOpen },
      { key: "calc", open: calcOpen },
      { key: "notes", open: notesOpen },
      { key: "blog", open: blogOpen },
      { key: "text", open: textReader.open },
      { key: "image", open: imageViewer.open },
      { key: "snake", open: snakeOpen },
    ];
    let topKey: string | null = null;
    let topZ = -1;
    for (const entry of openKeys) {
      if (!entry.open) continue;
      const z = zMap[entry.key] ?? 20;
      if (z >= topZ) {
        topZ = z;
        topKey = entry.key;
      }
    }
    return topKey;
  }, [
    blogOpen,
    browserState.open,
    calcOpen,
    filesOpen,
    imageViewer.open,
    notesOpen,
    snakeOpen,
    textReader.open,
    zMap,
  ]);

  const desktopItems = useMemo<DesktopItem[]>(() => {
    const projectSummaryByHost = new Map<string, string>(
      FEATURED_PROJECTS.map((project) => [
        new URL(project.href).host,
        project.summary,
      ]),
    );

    const builtInItems: DesktopItem[] = [
      {
        id: "files",
        label: "Files",
        ariaLabel: "Files",
        kind: "app",
        description:
          "Browse workspace folders, apps, brand assets, and pinned project shortcuts.",
        icon: <Folder className="h-6 w-6" />,
        open: () => {
          openFiles();
          bringToFront("files");
        },
        prefetch: () => {
          prefetchApp(loadFilesApp);
        },
      },
      {
        id: "readme",
        label: DESKTOP_README_FILE_NAME,
        ariaLabel: "Open desktop README",
        kind: "file",
        description: "Quick start notes for the robin.build desktop.",
        icon: <FileText className="h-6 w-6" />,
        open: () => {
          openTextReader({
            fileName: DESKTOP_README_FILE_NAME,
            content: DESKTOP_README_CONTENT,
          });
          bringToFront("text");
        },
        prefetch: () => {
          prefetchApp(loadTextReaderApp);
        },
      },
      {
        id: "blog",
        label: "Blog",
        ariaLabel: "Open Blog",
        kind: "app",
        description:
          "Read notes and project write-ups from Robin Obermaier with shareable URLs.",
        icon: <BookOpenText className="h-6 w-6" />,
        open: () => {
          openBlog();
          bringToFront("blog");
        },
        prefetch: () => {
          prefetchApp(loadBlogApp);
        },
      },
    ];

    const projectItems: DesktopItem[] = PROJECT_WEB_SHORTCUTS.map(
      (shortcut) => ({
        id: shortcut.id,
        label: shortcut.name,
        ariaLabel: `Open ${shortcut.name}`,
        kind: "link",
        href: shortcut.href,
        host: shortcut.host,
        description:
          projectSummaryByHost.get(shortcut.host) ??
          `Web shortcut to ${shortcut.host}.`,
        icon: (
          <img
            src={getShortcutIconSrc(shortcut, isDark)}
            alt={`${shortcut.name} logo`}
            width={48}
            height={48}
            draggable={false}
            className="h-8 w-8 rounded-[4px] object-contain"
            decoding="async"
            loading="lazy"
          />
        ),
        open: () => openInBrowser(shortcut.href),
        prefetch: () => {
          prefetchApp(loadBrowserApp);
        },
      }),
    );

    return [...builtInItems, ...projectItems];
  }, [
    bringToFront,
    isDark,
    openBlog,
    openFiles,
    openInBrowser,
    openTextReader,
  ]);

  const sortedDesktopItems = useMemo(
    () => sortDesktopItems(desktopItems, sortOrder),
    [desktopItems, sortOrder],
  );

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const openSelectedItems = useCallback(
    (ids: readonly string[], preferredLinkId?: string) => {
      const items = sortedDesktopItems.filter((item) => ids.includes(item.id));
      const selectedLinks = items.filter(
        (item): item is DesktopItem & { href: string } =>
          item.kind === "link" && Boolean(item.href),
      );
      const primaryLink =
        (preferredLinkId
          ? selectedLinks.find((item) => item.id === preferredLinkId)
          : undefined) ?? selectedLinks[0];

      for (const item of items) {
        if (item.kind !== "link") {
          item.open();
        }
      }

      if (primaryLink) {
        primaryLink.open();
        for (const extraLink of selectedLinks) {
          if (extraLink.id === primaryLink.id) continue;
          try {
            window.open(extraLink.href, "_blank", "noopener,noreferrer");
          } catch {
            // Popup blocking should not abort opening the remaining items.
          }
        }
        return true;
      }

      return false;
    },
    [sortedDesktopItems],
  );

  const openItemInfo = useCallback(
    (item: DesktopItem) => {
      const lines = [
        `# ${item.label}`,
        "",
        `Kind: ${item.kind}`,
        ...(item.host ? [`Host: ${item.host}`] : []),
        ...(item.href ? [`URL: ${item.href}`] : []),
        "",
        item.description,
      ];
      openTextReader({
        fileName: `${item.label} Info.txt`,
        content: lines.join("\n"),
      });
    },
    [openTextReader],
  );

  const openAboutDesktop = useCallback(() => {
    const lines = [
      "# About robin.build",
      "",
      `User: ${displayName}`,
      `Theme: ${isDark ? "Dark" : "Light"}`,
      "Typography: Satoma Sans 0.303 (SIL OFL 1.1) + Geist Mono",
      `Desktop icons: ${sortedDesktopItems.length}`,
      `Open windows: ${openWindowCount}`,
      "",
      "Shortcuts",
      "- Drag on empty desktop space to marquee-select icons",
      "- Cmd/Ctrl+Click or Shift+Click icons to multi-select",
      "- Right-click desktop or icons for contextual actions",
      "- Cmd/Ctrl+A selects all desktop icons",
      "- Enter opens selected icons; Esc clears selection",
    ];
    openTextReader({
      fileName: "About robin.build.txt",
      content: lines.join("\n"),
    });
  }, [
    displayName,
    isDark,
    openTextReader,
    openWindowCount,
    sortedDesktopItems.length,
  ]);

  const handleShortcutClick = useCallback(
    (item: DesktopItem, event: ReactMouseEvent<HTMLButtonElement>) => {
      keyboardSurfaceRef.current = "desktop";
      setContextMenu(null);

      if (event.metaKey || event.ctrlKey) {
        setSelectedIds((previous) =>
          previous.includes(item.id)
            ? previous.filter((id) => id !== item.id)
            : [...previous, item.id],
        );
        return;
      }

      if (event.shiftKey && selectedIds.length > 0) {
        const lastSelectedId = selectedIds[selectedIds.length - 1];
        const anchorIndex = sortedDesktopItems.findIndex(
          (entry) => entry.id === lastSelectedId,
        );
        const targetIndex = sortedDesktopItems.findIndex(
          (entry) => entry.id === item.id,
        );
        if (anchorIndex !== -1 && targetIndex !== -1) {
          const rangeStart = Math.min(anchorIndex, targetIndex);
          const rangeEnd = Math.max(anchorIndex, targetIndex);
          const rangeIds = sortedDesktopItems
            .slice(rangeStart, rangeEnd + 1)
            .map((entry) => entry.id);
          setSelectedIds(rangeIds);
          return;
        }
      }

      setSelectedIds([item.id]);
      item.open();
    },
    [selectedIds, sortedDesktopItems],
  );

  const handleShortcutContextMenu = useCallback(
    (item: DesktopItem, event: ReactMouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      keyboardSurfaceRef.current = "desktop";
      if (!selectedIdSet.has(item.id)) {
        setSelectedIds([item.id]);
      }
      setContextMenu({
        kind: "item",
        itemId: item.id,
        position: { x: event.clientX, y: event.clientY },
      });
    },
    [selectedIdSet],
  );

  const handleDesktopContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "[data-desktop-window='true'], [data-desktop-dock='true'], [data-desktop-statusbar='true'], [data-desktop-context-menu='true']",
        )
      ) {
        return;
      }

      event.preventDefault();
      keyboardSurfaceRef.current = "desktop";
      setContextMenu({
        kind: "desktop",
        position: { x: event.clientX, y: event.clientY },
      });
    },
    [],
  );

  const handleDesktopPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-desktop-interactive='true']")) {
        return;
      }

      keyboardSurfaceRef.current = "desktop";
      setContextMenu(null);
      dragCleanupRef.current?.();

      const activePointerId = event.pointerId;
      const startPoint: Point = { x: event.clientX, y: event.clientY };
      const additive = event.shiftKey || event.metaKey || event.ctrlKey;
      const baseSelection = additive ? selectedIds : [];
      let dragged = false;

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointerId) return;
        const currentPoint: Point = {
          x: moveEvent.clientX,
          y: moveEvent.clientY,
        };
        if (!dragged && !hasExceededDragThreshold(startPoint, currentPoint)) {
          return;
        }

        dragged = true;
        const rect = normalizeSelectionRect(startPoint, currentPoint);
        setMarqueeRect(rect);

        const hitIds: string[] = [];
        for (const item of sortedDesktopItems) {
          const buttonEl = iconButtonRefs.current.get(item.id);
          if (!buttonEl) continue;
          if (rectsIntersect(rect, buttonEl.getBoundingClientRect())) {
            hitIds.push(item.id);
          }
        }

        if (additive) {
          setSelectedIds(Array.from(new Set([...baseSelection, ...hitIds])));
        } else {
          setSelectedIds(hitIds);
        }
      };

      const finishDrag = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointerId) return;
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", finishDrag);
        window.removeEventListener("pointercancel", finishDrag);
        dragCleanupRef.current = null;
        setMarqueeRect(null);
        if (!dragged && !additive) {
          setSelectedIds([]);
        }
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", finishDrag);
      window.addEventListener("pointercancel", finishDrag);
      dragCleanupRef.current = () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", finishDrag);
        window.removeEventListener("pointercancel", finishDrag);
      };
    },
    [selectedIds, sortedDesktopItems],
  );

  // Desktop keyboard shortcuts (Escape, Cmd/Ctrl+A, Enter on selection)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const windowOwnsKeyboard =
        openWindowCount > 0 && keyboardSurfaceRef.current === "window";
      const insideEditableOrWindow = Boolean(
        windowOwnsKeyboard ||
        target?.isContentEditable ||
        target?.closest(
          "input, textarea, select, [data-desktop-window='true']",
        ),
      );

      if (event.key === "Escape") {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (selectedIds.length > 0 && !insideEditableOrWindow) {
          setSelectedIds([]);
        }
        return;
      }

      if (insideEditableOrWindow) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelectedIds(sortedDesktopItems.map((item) => item.id));
        return;
      }

      const focusedIconId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.desktopIconId
          : undefined;
      const canOpenSelectionWithEnter =
        document.activeElement === document.body ||
        document.activeElement === desktopRef.current ||
        (focusedIconId !== undefined &&
          selectedIds.length > 1 &&
          selectedIds.includes(focusedIconId));

      if (
        event.key === "Enter" &&
        !contextMenu &&
        selectedIds.length > 0 &&
        canOpenSelectionWithEnter
      ) {
        event.preventDefault();
        openSelectedItems(selectedIds, focusedIconId);
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    contextMenu,
    openSelectedItems,
    openWindowCount,
    selectedIds,
    sortedDesktopItems,
  ]);

  const cycleSortOrder = useCallback(() => {
    setSortOrder((current) => {
      if (current === "default") {
        showToast("Sorted icons A-Z");
        return "name-asc";
      }
      if (current === "name-asc") {
        showToast("Sorted icons Z-A");
        return "name-desc";
      }
      showToast("Reset icon order");
      return "default";
    });
  }, [showToast]);

  const contextMenuEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!contextMenu) return [];

    if (contextMenu.kind === "item") {
      const targetItem = sortedDesktopItems.find(
        (item) => item.id === contextMenu.itemId,
      );
      if (!targetItem) return [];

      const activeSelection = selectedIdSet.has(targetItem.id)
        ? sortedDesktopItems.filter((item) => selectedIdSet.has(item.id))
        : [targetItem];

      if (activeSelection.length > 1) {
        const selectedLinks = activeSelection.filter(
          (item): item is DesktopItem & { href: string } => Boolean(item.href),
        );
        const entries: ContextMenuEntry[] = [
          {
            id: "open-selected",
            label: `Open ${activeSelection.length} Selected`,
            icon: <ArrowUpRight className="h-3.5 w-3.5" />,
            onSelect: () => {
              openSelectedItems(
                activeSelection.map((item) => item.id),
                targetItem.id,
              );
            },
          },
        ];

        if (selectedLinks.length > 0) {
          entries.push({
            id: "copy-selected-links",
            label:
              selectedLinks.length === 1
                ? "Copy Link"
                : `Copy ${selectedLinks.length} Links`,
            icon: <Copy className="h-3.5 w-3.5" />,
            onSelect: () => {
              const payload = selectedLinks.map((item) => item.href).join("\n");
              void copyTextToClipboard(payload).then((copied) => {
                if (copied) {
                  haptic("success");
                  showToast(
                    selectedLinks.length === 1
                      ? "Copied link"
                      : `Copied ${selectedLinks.length} links`,
                  );
                } else {
                  showToast("Could not copy to clipboard");
                }
              });
            },
          });
        }

        entries.push(
          {
            id: "deselect-all",
            label: "Deselect All",
            icon: <X className="h-3.5 w-3.5" />,
            shortcut: "Esc",
            onSelect: () => setSelectedIds([]),
          },
          { id: "sep-multi-about", type: "separator" },
          {
            id: "about-desktop",
            label: "About robin.build",
            icon: <Info className="h-3.5 w-3.5" />,
            onSelect: openAboutDesktop,
          },
        );
        return entries;
      }

      const entries: ContextMenuEntry[] = [
        {
          id: "open-item",
          label: "Open",
          icon: <ArrowUpRight className="h-3.5 w-3.5" />,
          onSelect: targetItem.open,
        },
      ];

      if (targetItem.href) {
        const href = targetItem.href;
        entries.push(
          {
            id: "open-new-tab",
            label: "Open in New Tab",
            icon: <ExternalLink className="h-3.5 w-3.5" />,
            onSelect: () => {
              window.open(href, "_blank", "noopener,noreferrer");
            },
          },
          {
            id: "copy-link",
            label: "Copy Link",
            icon: <Copy className="h-3.5 w-3.5" />,
            onSelect: () => {
              void copyTextToClipboard(href).then((copied) => {
                if (copied) {
                  haptic("success");
                  showToast("Copied link");
                } else {
                  showToast("Could not copy to clipboard");
                }
              });
            },
          },
        );
      }

      entries.push(
        { id: "sep-item-info", type: "separator" },
        {
          id: "get-info",
          label: "Get Info",
          icon: <Info className="h-3.5 w-3.5" />,
          onSelect: () => openItemInfo(targetItem),
        },
        {
          id: "select-all",
          label: "Select All",
          icon: <CheckSquare className="h-3.5 w-3.5" />,
          shortcut: "⌘A",
          onSelect: () =>
            setSelectedIds(sortedDesktopItems.map((item) => item.id)),
        },
      );

      return entries;
    }

    const sortMenuLabel =
      sortOrder === "default"
        ? "Sort Icons (A-Z)"
        : sortOrder === "name-asc"
          ? "Sort Icons (Z-A)"
          : "Reset Icon Order";
    const sortMenuIcon =
      sortOrder === "default" ? (
        <ArrowDownAZ className="h-3.5 w-3.5" />
      ) : sortOrder === "name-asc" ? (
        <ArrowUpZA className="h-3.5 w-3.5" />
      ) : (
        <RotateCcw className="h-3.5 w-3.5" />
      );

    const desktopEntries: ContextMenuEntry[] = [
      {
        id: "open-notes",
        label: "Open Notes",
        icon: <StickyNote className="h-3.5 w-3.5" />,
        onSelect: () => {
          openNotes();
          bringToFront("notes");
        },
      },
      {
        id: "open-files",
        label: "Open Files",
        icon: <Folder className="h-3.5 w-3.5" />,
        onSelect: () => {
          openFiles();
          bringToFront("files");
        },
      },
      {
        id: "open-browser",
        label: "Open Browser",
        icon: <Compass className="h-3.5 w-3.5" />,
        onSelect: () => openBrowser(),
      },
      {
        id: "open-blog",
        label: "Open Blog",
        icon: <BookOpenText className="h-3.5 w-3.5" />,
        onSelect: () => {
          openBlog();
          bringToFront("blog");
        },
      },
      { id: "sep-desktop-organize", type: "separator" },
      {
        id: "select-all",
        label: "Select All Icons",
        icon: <CheckSquare className="h-3.5 w-3.5" />,
        shortcut: "⌘A",
        onSelect: () =>
          setSelectedIds(sortedDesktopItems.map((item) => item.id)),
      },
      {
        id: "sort-icons",
        label: sortMenuLabel,
        icon: sortMenuIcon,
        onSelect: cycleSortOrder,
      },
    ];

    if (openWindowCount > 0) {
      desktopEntries.push({
        id: "close-all-windows",
        label: "Close All Windows",
        icon: <X className="h-3.5 w-3.5" />,
        onSelect: closeAllWindows,
      });
    }

    desktopEntries.push(
      { id: "sep-desktop-system", type: "separator" },
      {
        id: "toggle-theme",
        label: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        icon: isDark ? (
          <SunDim className="h-3.5 w-3.5" />
        ) : (
          <Moon className="h-3.5 w-3.5" />
        ),
        onSelect: toggleTheme,
      },
      {
        id: "toggle-fullscreen",
        label: isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen",
        icon: isFullscreen ? (
          <Minimize2 className="h-3.5 w-3.5" />
        ) : (
          <Maximize2 className="h-3.5 w-3.5" />
        ),
        onSelect: () => {
          void toggleFullscreen();
        },
      },
      {
        id: "about-desktop",
        label: "About robin.build",
        icon: <Info className="h-3.5 w-3.5" />,
        onSelect: openAboutDesktop,
      },
    );

    return desktopEntries;
  }, [
    bringToFront,
    closeAllWindows,
    contextMenu,
    cycleSortOrder,
    isDark,
    isFullscreen,
    openAboutDesktop,
    openBlog,
    openBrowser,
    openFiles,
    openItemInfo,
    openNotes,
    openSelectedItems,
    openWindowCount,
    selectedIdSet,
    showToast,
    sortOrder,
    sortedDesktopItems,
    toggleFullscreen,
    toggleTheme,
  ]);

  return (
    <div
      className={cn("relative min-h-screen w-full select-none", className)}
      ref={desktopRef}
      onPointerDown={handleDesktopPointerDown}
      onContextMenu={handleDesktopContextMenu}
    >
      {/* Subtle morphing greeting in the background (pauses when a window covers it) */}
      <div className="pointer-events-none absolute inset-0 z-0 grid place-items-center">
        <MorphingText
          texts={morphingTexts}
          paused={openWindowCount > 0}
          className="text-foreground font-mono opacity-10"
        />
      </div>
      {/* Top-right status bar */}
      <div
        data-desktop-interactive="true"
        data-desktop-statusbar="true"
        className="pointer-events-none"
      >
        <StatusBar />
      </div>

      {/* Desktop icons */}
      <div className="absolute left-[calc(0.5rem+env(safe-area-inset-left,0px))] right-[calc(0.5rem+env(safe-area-inset-right,0px))] top-[calc(3.5rem+env(safe-area-inset-top,0px))] grid max-h-[calc(100dvh-9.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] grid-cols-3 justify-items-center gap-1.5 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] sm:left-[calc(1.5rem+env(safe-area-inset-left,0px))] sm:right-auto sm:top-6 sm:flex sm:max-h-[calc(100dvh-6.5rem)] sm:flex-col sm:flex-wrap sm:content-start sm:gap-3 sm:overflow-visible">
        {sortedDesktopItems.map((item) => (
          <DesktopShortcutButton
            key={item.id}
            id={item.id}
            label={item.label}
            ariaLabel={item.ariaLabel}
            selected={selectedIdSet.has(item.id)}
            buttonRef={(node) => {
              iconButtonRefs.current.set(item.id, node);
            }}
            onClick={(event) => handleShortcutClick(item, event)}
            onContextMenu={(event) => handleShortcutContextMenu(item, event)}
            onFocus={() => {
              keyboardSurfaceRef.current = "desktop";
            }}
            onPrefetch={item.prefetch}
            icon={item.icon}
          />
        ))}
      </div>

      {/* Click+drag marquee selection overlay */}
      {marqueeRect ? (
        <div
          aria-hidden="true"
          data-testid="desktop-marquee"
          className="pointer-events-none fixed z-[15] rounded-[4px] border border-foreground/35 bg-foreground/10 backdrop-blur-[1px]"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
          }}
        />
      ) : null}

      {/* Right-click context menu */}
      {contextMenu ? (
        <DesktopContextMenu
          ariaLabel={
            contextMenu.kind === "item"
              ? "Desktop item actions"
              : "Desktop actions"
          }
          position={contextMenu.position}
          entries={contextMenuEntries}
          onClose={() => setContextMenu(null)}
        />
      ) : null}

      {/* Brief desktop feedback toast */}
      {statusToast ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-20 z-40 mx-auto w-fit rounded-full border border-border bg-popover/95 px-3 py-1 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md"
        >
          {statusToast}
        </div>
      ) : null}

      {/* Dock (desktop) / Liquidium-style floating tab bar (mobile) pinned to bottom */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-center sm:bottom-1 sm:z-10">
        <div
          data-desktop-interactive="true"
          data-desktop-dock="true"
          className="pointer-events-auto w-full sm:w-fit"
        >
          <Dock
            compact
            items={[
              {
                icon: Compass,
                label: "Browser",
                ariaLabel: "Open Browser",
                active: activeWindowKey === "browser",
                isOpen: browserState.open,
                onPrefetch: () => {
                  prefetchApp(loadBrowserApp);
                },
                onClick: () => {
                  if (browserState.open && activeWindowKey === "browser") {
                    closeBrowser();
                    return;
                  }
                  openBrowser();
                },
              },
              {
                icon: Folder,
                label: "Files",
                ariaLabel: "Open Files",
                active: activeWindowKey === "files",
                isOpen: filesOpen,
                onPrefetch: () => {
                  prefetchApp(loadFilesApp);
                },
                onClick: () => {
                  if (filesOpen && activeWindowKey === "files") {
                    closeFiles();
                    return;
                  }
                  openFiles();
                  bringToFront("files");
                },
              },
              {
                icon: Calculator,
                label: "Calculator",
                mobileLabel: "Calc",
                ariaLabel: "Open Calculator",
                active: activeWindowKey === "calc",
                isOpen: calcOpen,
                onPrefetch: () => {
                  prefetchApp(loadCalculatorApp);
                },
                onClick: () => {
                  if (calcOpen && activeWindowKey === "calc") {
                    closeCalc();
                    return;
                  }
                  openCalc();
                  bringToFront("calc");
                },
              },
              {
                icon: StickyNote,
                label: "Notes",
                ariaLabel: "Open Notes",
                active: activeWindowKey === "notes",
                isOpen: notesOpen,
                onPrefetch: () => {
                  prefetchApp(loadNotesApp);
                },
                onClick: () => {
                  if (notesOpen && activeWindowKey === "notes") {
                    closeNotes();
                    return;
                  }
                  openNotes();
                  bringToFront("notes");
                },
              },
              {
                icon: BookOpenText,
                label: "Blog",
                ariaLabel: "Open Blog",
                active: activeWindowKey === "blog",
                isOpen: blogOpen,
                onPrefetch: () => {
                  prefetchApp(loadBlogApp);
                },
                onClick: () => {
                  if (blogOpen && activeWindowKey === "blog") {
                    closeBlog();
                    return;
                  }
                  openBlog();
                  bringToFront("blog");
                },
              },
              {
                icon: isDark ? SunDim : Moon,
                label: "Theme",
                ariaLabel: "Toggle theme",
                onClick: toggleTheme,
              },
            ]}
          />
        </div>
      </div>

      {/* App windows stay in an isolated stacking context below mobile dock (z-90) and context menu (z-100) */}
      <div className="pointer-events-none absolute inset-0 z-20 isolate">
        {filesOpen && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.files ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("files")}
            >
              <AppWindow
                title="Files"
                onClose={closeFiles}
                onMinimize={closeFiles}
                dragConstraints={desktopRef}
                initialWidth={980}
                initialHeight={600}
              >
                <Suspense fallback={<WindowLoading label="Files" />}>
                  <FilesApp
                    onOpenText={openTextReader}
                    onOpenImage={openImageViewer}
                    onOpenLink={({ href }) => openInBrowser(href)}
                    onOpenApp={({ appId }) => {
                      if (appId === "calculator") {
                        openCalc();
                        bringToFront("calc");
                      } else if (appId === "notes") {
                        openNotes();
                        bringToFront("notes");
                      } else if (appId === "blog") {
                        openBlog();
                        bringToFront("blog");
                      } else if (appId === "snake") {
                        openSnake();
                        bringToFront("snake");
                      } else if (appId === "files") {
                        openFiles();
                        bringToFront("files");
                      } else if (appId === "browser") {
                        openBrowser();
                      }
                    }}
                  />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {browserState.open && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.browser ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("browser")}
            >
              <AppWindow
                title="Browser"
                onClose={closeBrowser}
                onMinimize={closeBrowser}
                dragConstraints={desktopRef}
                initialWidth={1100}
                initialHeight={680}
                minWidth={460}
                minHeight={360}
              >
                <Suspense fallback={<WindowLoading label="Browser" />}>
                  <BrowserApp initialUrl={browserState.url} />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {calcOpen && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.calc ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("calc")}
            >
              <AppWindow
                title="Calculator"
                onClose={closeCalc}
                onMinimize={closeCalc}
                dragConstraints={desktopRef}
                initialWidth={360}
                initialHeight={610}
                minWidth={280}
                minHeight={360}
                resizable={false}
              >
                <Suspense fallback={<WindowLoading label="Calculator" />}>
                  <CalculatorApp />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {notesOpen && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.notes ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("notes")}
            >
              <AppWindow
                title="Notes"
                onClose={closeNotes}
                onMinimize={closeNotes}
                dragConstraints={desktopRef}
                initialWidth={820}
                initialHeight={560}
              >
                <Suspense fallback={<WindowLoading label="Notes" />}>
                  <NotesApp />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {blogOpen && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.blog ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("blog")}
            >
              <AppWindow
                title="Blog"
                onClose={closeBlog}
                onMinimize={closeBlog}
                dragConstraints={desktopRef}
                initialWidth={960}
                initialHeight={660}
                minWidth={360}
                minHeight={420}
              >
                <Suspense fallback={<WindowLoading label="Blog" />}>
                  <BlogApp initialSlug={initialBlogSlug} />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {textReader.open && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.text ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("text")}
            >
              <AppWindow
                title={textReader.fileName ?? "Text Reader"}
                onClose={closeTextReader}
                onMinimize={closeTextReader}
                dragConstraints={desktopRef}
                initialWidth={780}
                initialHeight={520}
              >
                <Suspense fallback={<WindowLoading label="Text Reader" />}>
                  <TextReaderApp
                    fileName={textReader.fileName ?? "Untitled.txt"}
                    content={textReader.content ?? ""}
                  />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {imageViewer.open && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.image ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("image")}
            >
              <AppWindow
                title={imageViewer.fileName ?? "Image Viewer"}
                onClose={closeImageViewer}
                onMinimize={closeImageViewer}
                dragConstraints={desktopRef}
                initialWidth={720}
                initialHeight={560}
              >
                <Suspense fallback={<WindowLoading label="Image Viewer" />}>
                  <ImageViewerApp
                    fileName={imageViewer.fileName ?? "image"}
                    src={imageViewer.src ?? ""}
                  />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}

        {snakeOpen && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{ zIndex: zMap.snake ?? 20 }}
          >
            <div
              data-desktop-interactive="true"
              data-desktop-window="true"
              className="pointer-events-auto"
              onPointerDown={() => bringToFront("snake")}
            >
              <AppWindow
                title="Snake"
                onClose={closeSnake}
                onMinimize={closeSnake}
                dragConstraints={desktopRef}
                initialWidth={520}
                initialHeight={640}
              >
                <Suspense fallback={<WindowLoading label="Snake" />}>
                  <SnakeApp />
                </Suspense>
              </AppWindow>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
