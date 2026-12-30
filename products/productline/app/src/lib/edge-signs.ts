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

/** Where along its edge a sign stands. */
export type Place = "start" | "middle" | "end";

/** The place where a sign hides the least: no name if it can, then the least of the boxes; the middle when they are equal. */
export function clearest(places: Record<Place, Rect>, names: Rect[], boxes: Rect[]): Place {
  const covered = (sign: Rect, all: Rect[]) => all.reduce((sum, r) => sum + overlap(r.x, r.w, sign.x, sign.w) * overlap(r.y, r.h, sign.y, sign.h), 0);
  const [best] = (["middle", "start", "end"] as const)
    .map((place) => ({ place, name: covered(places[place], names), box: covered(places[place], boxes) }))
    .sort((a, b) => a.name - b.name || a.box - b.box);
  return best.place;
}

/**
 * How far the view moves to show a side's hidden boxes: all of them, or from the nearest on where they don't fit.
 * `clear` is the height of a sign above or below, which they keep clear of if there is room.
 */
export function wayTo(side: Side, boxes: Point[], view: Rect, clear = 0): Point {
  const along = side === "left" || side === "right" ? "x" : "y";
  const back = side === "left" || side === "above";
  const nearest = boxes.reduce((a, b) => (back === b[along] > a[along] ? b : a));
  const axis = (k: "x" | "y", length: number, start: number, size: number) => {
    const at = boxes.map((p) => p[k]);
    const near = nearest[k];
    const atEdge = back ? near + length + MARGIN - start - size + (k === "y" ? clear : 0) : near - MARGIN - start - (k === "y" ? clear : 0);
    // What the sign on the opposite side covers; the one on this side goes once all its boxes are in view.
    const room = k === "y" ? clear : 0;
    const from = Math.min(...at), to = Math.max(...at) + length;
    return shift(from, to, start + (back ? 0 : room), size - room) ?? shift(from, to, start, size) ?? (k === along ? atEdge : shift(near, near + length, start, size) ?? near - MARGIN - start);
  };
  return { x: axis("x", NODE_W, view.x, view.w), y: axis("y", NODE_H, view.y, view.h) };
}
