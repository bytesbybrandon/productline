import type { Point } from "./archline.ts";
import { NODE_H, NODE_W, type Rect } from "./layout.ts";

export const SIDES = ["above", "left", "right", "below"] as const;
export type Side = (typeof SIDES)[number];

// The room left between a box brought into view and the edge.
const MARGIN = 12;

/** How much of a length lies within a stretch. */
const overlap = (at: number, length: number, from: number, size: number) => Math.max(0, Math.min(at + length, from + size) - Math.max(at, from));

/** The boxes of which more than half is out of view, each on the nearest of the sides it is past. */
export function hiddenBoxes(boxes: Iterable<Point>, view: Rect): Record<Side, Point[]> {
  const hidden: Record<Side, Point[]> = { above: [], left: [], right: [], below: [] };
  for (const p of boxes) {
    if (overlap(p.x, NODE_W, view.x, view.w) * overlap(p.y, NODE_H, view.y, view.h) >= (NODE_W * NODE_H) / 2) continue;
    const past = { above: view.y - p.y, left: view.x - p.x, right: p.x + NODE_W - view.x - view.w, below: p.y + NODE_H - view.y - view.h };
    const [first, ...others] = SIDES.filter((s) => past[s] > 0);
    if (first) hidden[others.reduce((a, b) => (past[b] < past[a] ? b : a), first)].push(p);
  }
  return hidden;
}

/** The shortest way that brings a stretch into view; null when it is longer than the view. */
function shift(from: number, to: number, start: number, size: number): number | null {
  if (to - from + 2 * MARGIN > size) return null;
  return Math.min(0, from - MARGIN - start) + Math.max(0, to + MARGIN - start - size);
}

/** How far the view moves to show a side's hidden boxes: all of them, or from the nearest on where they don't fit. */
export function wayTo(side: Side, boxes: Point[], view: Rect): Point {
  const along = side === "left" || side === "right" ? "x" : "y";
  const back = side === "left" || side === "above";
  const nearest = boxes.reduce((a, b) => (back === b[along] > a[along] ? b : a));
  const axis = (k: "x" | "y", length: number, start: number, size: number) => {
    const at = boxes.map((p) => p[k]);
    const near = nearest[k];
    const atEdge = back ? near + length + MARGIN - start - size : near - MARGIN - start;
    return shift(Math.min(...at), Math.max(...at) + length, start, size) ?? (k === along ? atEdge : shift(near, near + length, start, size) ?? near - MARGIN - start);
  };
  return { x: axis("x", NODE_W, view.x, view.w), y: axis("y", NODE_H, view.y, view.h) };
}
