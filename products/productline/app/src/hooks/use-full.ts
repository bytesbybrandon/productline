import { useEffect } from "react";

/**
 * Full screen over the display while `full` is on, and back when the browser leaves it or Esc is pressed.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 1 measured by ESLint's complexity rule, its effect 3 and its handlers 3, 3 and 5; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useFull(full: boolean, leave: () => void) {
  useEffect(() => {
    if (!full) return;
    // The browser says late that an earlier full screen has ended, so only an end after this one's start counts.
    let on = false;
    let left = false;
    // Safari takes Esc for itself, and when it comes at once, both events come after the end: the promise tells of the start (#558).
    document.documentElement.requestFullscreen?.().then(() => {
      on = true;
      if (!left && !document.fullscreenElement) leave();
    }, () => {});
    const out = () => {
      if (document.fullscreenElement) on = true;
      else if (on) leave();
    };
    // The model pane is off here, and an undo key would still reach its text and damage the next undo (spec 081 FR-014).
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
      if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) e.preventDefault();
    };
    document.addEventListener("fullscreenchange", out);
    document.addEventListener("keydown", key);
    return () => {
      left = true;
      document.removeEventListener("fullscreenchange", out);
      document.removeEventListener("keydown", key);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [full, leave]);
}
