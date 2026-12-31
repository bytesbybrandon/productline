import { useEffect, useLayoutEffect, useRef, useState } from "react";

const SETTLED_MS = 400;

/**
 * The size of a drawing in words for a screen reader, once it stays after a zoom of the reader's own (#496, #607). Fit follows each new size of the pane without a word.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 2 at most, counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e heard.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useZoomHeard(words: string) {
  const [zooms, setZooms] = useState(0);
  const [heard, setHeard] = useState("");
  const size = useRef("");
  useLayoutEffect(() => {
    size.current = words;
  });
  useEffect(() => {
    if (!zooms) return;
    const timer = setTimeout(() => setHeard(size.current), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [zooms]);
  return { heard, setHeard, onZoom: () => setZooms((n) => n + 1) };
}
