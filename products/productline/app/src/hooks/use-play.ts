import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Part, Shown } from "@/lib/frontline";
import { flowsOf, screenAt, type Flow } from "@/lib/frontline-play";
import { isPart } from "@/lib/frontline-view";

const find = (what: string) => document.querySelector<HTMLElement>(what);
const MARK = 8; // the mark around the button
const next = () => find(".board .one .is-next");
const cue = () => find(".cue")!.getBoundingClientRect();

/** Whether the marked button can be seen, clear of the line above it that says to press it. */
function seen(): boolean {
  const [at, view] = [next()?.getBoundingClientRect(), find(".one .view")?.getBoundingClientRect()];
  return Boolean(at && view && at.top - MARK >= Math.max(cue().bottom, view.top) && at.bottom + MARK <= Math.min(innerHeight, view.bottom));
}

/** Scrolls as little as shows the marked button below that line. */
function reveal() {
  const at = next();
  if (!at || !find(".cue") || seen()) return;
  at.scrollIntoView({ block: "nearest" });
  const { top, bottom } = at.getBoundingClientRect();
  const by = Math.min(0, top - cue().bottom - 2 * MARK) || Math.max(0, bottom + 2 * MARK - innerHeight);
  for (const scroller of [find("#stage")!, window]) scroller.scrollBy(0, by); // only one of them scrolls, by the window's width
}

interface Options {
  shown: Shown | null;
  text: string;
  /** The open model: another one can hold the same text. */
  model: number;
  /** What changes how the open screen is drawn, and not which: the level, the look and the size. */
  drawnBy: unknown[];
  /** Opens a stop's screen; the first stop also changes the level. */
  onOpen: (screen: string | null, first: boolean) => void;
}

export interface Play {
  /** The engine has read a model. */
  ready: boolean;
  flows: Flow[];
  /** The flow that Play starts or that is being played. */
  flow: Flow | undefined;
  choose: (name: string) => void;
  /** The place in the flow's stops, their number at its end, or null when nothing is played. */
  stop: number | null;
  press: Part | null;
  to: (stop: number) => void;
  exit: () => void;
  /** Takes the press of a button on the screen when it is the marked one. */
  pressed: (p: Part) => boolean;
}

/**
 * Playing one of the model's flows, stop by stop (spec 085). A change of the text or the model ends it.
 * At a new stop the focus goes to the line that says what to do, and the button to press is scrolled to.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(n) per engine result in the model's size, as the engine's walk is
 * - Cyclomatic Complexity (CC): 6 measured by ESLint's complexity rule, its scroll effect and its key handler 4; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: the flows, per engine result
 */
export function usePlay({ shown, text, model, drawnBy, onOpen }: Options): Play {
  const flows = useMemo(() => (shown ? flowsOf(shown) : []), [shown]);
  const [name, choose] = useState("");
  const [stop, setStop] = useState<number | null>(null);
  const flow = flows.find((f) => f.name === name) ?? flows[0];
  const press = (stop !== null && flow?.stops[stop]?.press) || null;
  const playing = stop !== null;
  const was = useRef(false);
  const visible = useRef(false);
  useEffect(() => setStop(null), [shown, text, model]);
  useLayoutEffect(() => {
    if (stop !== null) {
      find("#stage")!.scrollTop = 0;
      find("#stage")!.scrollIntoView({ block: "start" });
      find(".cue")!.focus({ preventScroll: true });
    } else if (was.current && document.activeElement === document.body) find("#play")!.focus(); // the pressed button went away
    was.current = stop !== null;
    // Before the next paint, and after the board has set the screen's scale, which moves it.
    const frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [stop]);
  // The screen drawn another way keeps the marked button in view when it was; else the page stays and only the screen scrolls to it.
  useLayoutEffect(() => {
    if (!was.current) return;
    const frame = requestAnimationFrame(() => {
      const stage = find("#stage")!;
      const [top, y] = [stage.scrollTop, scrollY];
      reveal();
      if (!visible.current) { stage.scrollTop = top; scrollTo(0, y); }
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list is what the caller names
  }, drawnBy);
  useEffect(() => {
    if (!playing) return;
    // Before React draws the choice: a radio changes on its click, a select on its change.
    const before = (e: Event) => { if (e.type === "click" || e.target instanceof HTMLSelectElement) visible.current = seen(); };
    document.addEventListener("click", before, true);
    // The model's text is out of sight, and an undo key would still reach it, as in full screen.
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) e.preventDefault(); };
    document.addEventListener("change", before, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", before, true);
      document.removeEventListener("change", before, true);
      document.removeEventListener("keydown", key);
    };
  }, [playing]);
  const to = (at: number) => { setStop(at); onOpen(screenAt(flow!, at), stop === null); };
  const pressed = (p: Part) => {
    if (!isPart(press, p)) return false;
    to(stop! + 1);
    return true;
  };
  return { ready: shown !== null, flows, flow, choose, stop, press, to, exit: () => setStop(null), pressed };
}
