import { useEffect } from "react";
import type { ProjectTab } from "@/hooks/use-project";

// A slider and a color picker are inputs too, with no undo of their own.
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !t.matches('[type="range"], [type="color"]') && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/**
 * Ctrl+Z outside a text field is the page's undo: the project's, or in frontline's app the model text's; inside the text box it is the browser's (spec 069 FR-021). While a flow is
 * played or a screen is full, the Screens side takes the key.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1) per key
 * - Cyclomatic Complexity (CC): 10, in the key handler, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e undo.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useUndoKeys({ undo, redo }: Pick<ProjectTab, "undo" | "redo">) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
}
