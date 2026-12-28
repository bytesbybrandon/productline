import { useEffect, useState } from "react";
import { runFrontline, type Shown as Result } from "@/lib/frontline";
import { MOST } from "@/lib/frontline-models";

export const TOO_LARGE = { ok: false, message: "This model is too large to draw", line: undefined } as const;

/**
 * Runs the engine on the text, at once for an example and 300 ms after typing stops, and keeps the last result that parsed.
 * A text over the limit for files is not run: at 988 kB the engine and the board hold the page for half a minute.
 * Marks pl:status and pl:painted after each run, for the keypress budget (e2e-frontline/budget.spec.ts).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(n) per run in the model's size
 * - Cyclomatic Complexity (CC): 1 measured by ESLint's complexity rule, its run effect 2, its timer 5 and its mark effect 2; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useRun(text: string, typed: React.MutableRefObject<boolean>) {
  const [shown, setShown] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [line, setLine] = useState<number>();
  const [read, setRead] = useState<string | null>(null);
  const [from, setFrom] = useState(text);
  const [runs, setRuns] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      const r = text.length > MOST ? TOO_LARGE : runFrontline(text);
      if (r.ok) { setShown(r); setFrom(text); }
      setError(r.ok ? "" : r.message);
      setLine(r.ok ? undefined : r.line);
      setRead(text);
      setRuns((n) => n + 1);
    }, typed.current ? 300 : 0);
    typed.current = false;
    return () => clearTimeout(timer);
  }, [text, typed]);
  // PERFORMANCE-STANDARDS.md: pl:status once the result is in the page, pl:painted after the next frame is drawn.
  useEffect(() => {
    if (!runs) return;
    performance.mark("pl:status");
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => performance.mark("pl:painted")); });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [runs]);
  // pending: the result is for an older text. from: the text of the last result that parsed.
  return { shown, from, error, line, pending: read !== text };
}
