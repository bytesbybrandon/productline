import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Point } from "@/lib/archline";
import { SIDES, clearest, hiddenBoxes, wayTo, type Place, type Side } from "@/lib/edge-signs";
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
// How much of the view a sign takes there, with a little room, and how far it stands from the canvas's sides.
const SIGN_ROOM = 40, SIGN_SIDE = 12;
// The scrolling rests when nothing has moved for this long.
const REST_MS = 150;
const ABOVE_AT = { start: "left-3", middle: "left-1/2 -translate-x-1/2", end: "right-3" };
const BELOW_AT = { start: "col-start-1 justify-self-start", middle: "col-start-2", end: "col-start-3 justify-self-end" };
const MIDDLE: Record<"above" | "below", Place> = { above: "middle", below: "middle" };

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

  // On a phone the signs above and below stand where they hide the least.
  const [places, setPlaces] = useState(MIDDLE);
  const moving = useRef(0);

  const place = useCallback(() => {
    const el = containerRef.current!;
    if (!down || !el.parentElement) return;
    const { left, width } = el.getBoundingClientRect();
    const rects = (selector: string) => [...svgRef.current!.querySelectorAll(selector)].map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    const names = rects(".al-node-label"), boxes = rects(".al-node-box");
    const at = (side: "above" | "below") => {
      const sign = el.parentElement!.querySelector(`[data-testid="edge-sign-${side}"]`)?.getBoundingClientRect();
      if (!sign) return "middle";
      const from = (x: number) => ({ x, y: sign.y, w: sign.width, h: sign.height });
      return clearest({ start: from(left + SIGN_SIDE), middle: from(left + (width - sign.width) / 2), end: from(left + width - SIGN_SIDE - sign.width) }, names, boxes);
    };
    const next = { above: at("above"), below: at("below") };
    setPlaces((old) => (old.above === next.above && old.below === next.below ? old : next));
  }, [containerRef, svgRef, down]);

  const read = useCallback(() => {
    const v = visiblePart(containerRef.current!, svgRef.current!, box);
    const view = down ? { ...v, y: v.y + DOWN_TOP / v.scale, h: v.h - (DOWN_TOP + DOWN_BOTTOM) / v.scale } : v;
    return { view, hidden: hiddenBoxes(positions.values(), view) };
  }, [containerRef, svgRef, box, down, positions]);

  useLayoutEffect(() => {
    let first = true;
    const stop = onVisiblePart(containerRef.current!, svgRef.current!, () => {
      const { hidden } = read();
      // A sign keeps its place while the drawing moves.
      if (!first) {
        clearTimeout(moving.current);
        moving.current = window.setTimeout(() => {
          moving.current = 0;
          place();
        }, REST_MS);
      }
      first = false;
      setCounts((old) => (SIDES.every((s) => old[s] === hidden[s].length) ? old : { above: hidden.above.length, left: hidden.left.length, right: hidden.right.length, below: hidden.below.length }));
    });
    return () => {
      stop();
      clearTimeout(moving.current);
      moving.current = 0;
    };
  }, [containerRef, svgRef, read, place]);

  useLayoutEffect(() => {
    if (!moving.current) place();
  }, [counts, place]);

  const show = (side: Side) => {
    const { view, hidden } = read();
    if (!hidden[side].length) return;
    onNavigate();
    const way = wayTo(side, hidden[side], view, down ? SIGN_ROOM / view.scale : 0);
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
        className={cn(
          "pointer-events-auto relative h-8 gap-1.5 rounded-2xl bg-card/95 px-3 text-xs font-semibold shadow-lg shadow-primary/5 backdrop-blur",
          // It looks 32 px high, and a finger has a little more than 44.
          "after:absolute after:inset-x-0 after:content-[''] [@media(pointer:coarse)]:after:-inset-y-2",
          side === "above" && down ? `absolute top-10 ${ABOVE_AT[places.above]}` : PLACE[side],
          side === "below" && `row-start-1 ${BELOW_AT[down ? places.below : "middle"]}`,
        )}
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
          {sign("below")}
          <div className="pointer-events-auto col-start-3 row-start-1 justify-self-end">{map}</div>
        </div>
        {children}
      </div>
    </>
  );
}
