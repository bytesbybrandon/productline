import { useEffect, useRef, useState } from "react";
import { runFrontline, type Run, type Shown as Result } from "@/lib/frontline";
import { MOST } from "@/lib/frontline-view";

export const TOO_LARGE = { ok: false, message: "This model is too large to draw", line: undefined } as const;

// The status line: the parser's error, and that the screens shown are older when there are any; else what a pressed button would record.
// ModelNotice says that a model is too large.
/** `copied` comes first: a model with an error can be copied too. */
export const say = (error: string, kept: boolean, said: string, copied = "") => copied || (error === TOO_LARGE.message ? kept && "The screens are from the last version that was drawn." : error && kept ? `${error}. The screens are from the last version that parsed.` : error || said);

/**
 * Runs the engine on the text, at once for an example and 300 ms after typing stops, and keeps the last result that parsed.
 * productline passes its own pause, the parser that all its sides share (spec 086 FR-015) and the last text that parsed on any side.
 * A text over the limit for files is not run: at 988 kB the engine and the board hold the page for half a minute.
 * A correction has already run the engine on the text it writes, so it hands that result to `take`, and no second run draws the old screens in between.
 * Marks pl:status and pl:painted after each run, for the keypress budget (e2e-frontline/budget.spec.ts).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(n) per run in the model's size
 * - Cyclomatic Complexity (CC): 3 measured by ESLint's complexity rule, its first result 6, keep 4, take 2, run effect 3 and timer 2, and its mark effect 2; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useRun(text: string, typed: React.MutableRefObject<boolean>, { pause = 300, parse, last }: { pause?: number; parse?: (text: string) => unknown; last?: string } = {}) {
  // A side that opens on a text with an error starts from the last one without.
  const [shown, setShown] = useState<Result | null>(() => {
    if (!last || last === text || !text.trim() || last.length > MOST) return null;
    const r = runFrontline(last, undefined, parse);
    return r.ok ? r : null;
  });
  const [error, setError] = useState("");
  const [line, setLine] = useState<number>();
  const [read, setRead] = useState<string | null>(null);
  const [from, setFrom] = useState(shown ? last! : text);
  const [runs, setRuns] = useState(0);
  const taken = useRef<string | null>(null);
  const keep = (text: string, r: Run | typeof TOO_LARGE) => {
    if (r.ok) { setShown(r); setFrom(text); }
    setError(r.ok ? "" : r.message);
    setLine(r.ok ? undefined : r.line);
    setRead(text);
    setRuns((n) => n + 1);
  };
  const take = (text: string, r: Result) => {
    if (text.length > MOST) return;
    taken.current = text;
    keep(text, r);
  };
  useEffect(() => {
    const has = taken.current === text;
    taken.current = null;
    if (has) return;
    const timer = setTimeout(() => keep(text, text.length > MOST ? TOO_LARGE : runFrontline(text, undefined, parse)), typed.current ? pause : 0);
    typed.current = false;
    return () => clearTimeout(timer);
  }, [text, typed, pause, parse]);
  // PERFORMANCE-STANDARDS.md: pl:status once the result is in the page, pl:painted after the next frame is drawn.
  useEffect(() => {
    if (!runs) return;
    performance.mark("pl:status");
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => performance.mark("pl:painted")); });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [runs]);
  // pending: the result is for an older text. from: the text of the last result that parsed.
  return { shown, from, error, line, pending: read !== text, take };
}
