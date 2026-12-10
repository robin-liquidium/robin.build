export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type DesktopSortOrder = "default" | "name-asc" | "name-desc";

export const DRAG_SELECTION_THRESHOLD_PX = 4;

/** Normalizes any drag start/end pair into a top-left anchored bounding rectangle. */
export function normalizeSelectionRect(start: Point, current: Point): Rect {
  const left = Math.min(start.x, current.x);
  const top = Math.min(start.y, current.y);
  const right = Math.max(start.x, current.x);
  const bottom = Math.max(start.y, current.y);

  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/** Returns true once pointer movement exceeds the marquee activation threshold. */
export function hasExceededDragThreshold(
  start: Point,
  current: Point,
  threshold = DRAG_SELECTION_THRESHOLD_PX,
): boolean {
  return (
    Math.abs(current.x - start.x) >= threshold ||
    Math.abs(current.y - start.y) >= threshold
  );
}

/** Checks whether two axis-aligned rectangles overlap. */
export function rectsIntersect(
  a: Pick<Rect, "left" | "top" | "right" | "bottom">,
  b: Pick<Rect, "left" | "top" | "right" | "bottom">,
): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

/** Clamps a floating context menu anchor so it stays fully within the viewport. */
export function clampMenuPosition(
  anchor: Point,
  menuSize: { width: number; height: number },
  viewport: { width: number; height: number },
  padding = 8,
): Point {
  const maxX = Math.max(padding, viewport.width - menuSize.width - padding);
  const maxY = Math.max(padding, viewport.height - menuSize.height - padding);

  return {
    x: Math.min(Math.max(anchor.x, padding), maxX),
    y: Math.min(Math.max(anchor.y, padding), maxY),
  };
}

/** Returns desktop items in either canonical or alphabetical order. */
export function sortDesktopItems<T extends { label: string }>(
  items: readonly T[],
  order: DesktopSortOrder,
): T[] {
  if (order === "default") return [...items];

  const direction = order === "name-asc" ? 1 : -1;
  return [...items].sort(
    (itemA, itemB) =>
      itemA.label.localeCompare(itemB.label, undefined, {
        sensitivity: "base",
      }) * direction,
  );
}
