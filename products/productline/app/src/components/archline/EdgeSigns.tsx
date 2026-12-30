import { useCallback, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Point } from "@/lib/archline";
import { SIDES, hiddenBoxes, wayTo, type Side } from "@/lib/edge-signs";
import type { Rect } from "@/lib/layout";
import { cn } from "@/lib/utils";
import { onVisiblePart, visiblePart } from "@/lib/visible-part";

const ICON = { above: ArrowUp, left: ArrowLeft, right: ArrowRight, below: ArrowDown };
const WHERE = { above: "above", left: "to the left", right: "to the right", below: "below" };
// Clear of the legend at the top right and of the minimap and the tools at the bottom.
const PLACE = {
  above: "absolute left-[min(50%,100%-17rem)] top-3 -translate-x-1/2",
  left: "absolute left-3 top-[max(6rem,27%)]",
  right: "absolute right-3 top-[max(6rem,27%)]",
  below: "",
};
const NONE = { above: 0, left: 0, right: 0, below: 0 };
// What the legend's row and the tools cover on a phone. The canvas has the same room around its drawing there.
const DOWN_TOP = 40, DOWN_BOTTOM = 80;

interface Props {
  /** Where the boxes are; the same while one is dragged, so that the signs stay still. */
  positions: Map<string, Point>;
  box: Rect;
  /** On a phone the drawing goes from the top down, under the legend's row and the tools. */
  down: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  svgRef: RefObject<SVGSVGElement | null>;
  /** Called before a sign moves the canvas, to stop any movement still under way. */
  onNavigate: () => void;
  map: ReactNode;
  /** The tools at the bottom. */
  children: ReactNode;
}

/** A sign on each side where boxes are out of view, with their number; pressing it brings them into view. It keeps its own state, so that panning doesn't render the drawing again. */
export function EdgeSigns({ positions, box, down, containerRef, svgRef, onNavigate, map, children }: Props) {
  const [counts, setCounts] = useState(NONE);
  const [focused, setFocused] = useState<Side | null>(null);

  const read = useCallback(() => {
    const v = visiblePart(containerRef.current!, svgRef.current!, box);
    const view = down ? { ...v, y: v.y + DOWN_TOP / v.scale, h: v.h - (DOWN_TOP + DOWN_BOTTOM) / v.scale } : v;
    return { view, hidden: hiddenBoxes(positions.values(), view) };
  }, [containerRef, svgRef, box, down, positions]);

  useLayoutEffect(
    () =>
      onVisiblePart(containerRef.current!, svgRef.current!, () => {
        const { hidden } = read();
        setCounts((old) => (SIDES.every((s) => old[s] === hidden[s].length) ? old : { above: hidden.above.length, left: hidden.left.length, right: hidden.right.length, below: hidden.below.length }));
      }),
    [containerRef, svgRef, read],
  );

  const show = (side: Side) => {
    const { view, hidden } = read();
    if (!hidden[side].length) return;
    onNavigate();
    const way = wayTo(side, hidden[side], view);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    containerRef.current!.scrollBy({ left: way.x * view.scale, top: way.y * view.scale, behavior: still ? "auto" : "smooth" });
  };

  const sign = (side: Side) => {
    const n = counts[side];
    // One that has the keyboard's focus stays until the focus leaves it, or the focus would be lost.
    if (!n && focused !== side) return null;
    const Icon = ICON[side];
    return (
      <Button
        key={side}
        variant="outline"
        className={cn("pointer-events-auto h-8 gap-1.5 rounded-2xl bg-card/95 px-3 text-xs font-semibold shadow-lg shadow-primary/5 backdrop-blur [@media(pointer:coarse)]:h-11", PLACE[side], side === "above" && down && "left-1/2 top-10")}
        // A press with a pointer leaves the focus where it is.
        onMouseDown={(e) => e.preventDefault()}
        onFocus={() => setFocused(side)}
        onBlur={() => setFocused(null)}
        onClick={() => show(side)}
        aria-disabled={!n || undefined}
        aria-label={n ? `Show ${n} more ${n === 1 ? "box" : "boxes"} ${WHERE[side]}` : `No more boxes ${WHERE[side]}`}
        data-testid={`edge-sign-${side}`}
      >
        {side === "left" && <Icon aria-hidden="true" />}
        {n} more
        {side !== "left" && <Icon aria-hidden="true" />}
      </Button>
    );
  };

  return (
    <>
      {sign("above")}
      {sign("left")}
      {sign("right")}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2 px-3">
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-end">
          <div className="col-start-2">{sign("below")}</div>
          <div className="pointer-events-auto col-start-3 justify-self-end">{map}</div>
        </div>
        {children}
      </div>
    </>
  );
}
