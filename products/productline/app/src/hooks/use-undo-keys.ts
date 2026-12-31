import { useEffect } from "react";
import type { ProjectTab } from "@/hooks/use-project";
import { canMiss, stepIn, typedElsewhere } from "@/lib/text-undo";

// A slider and a color picker are inputs too, with no undo of their own.
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !t.matches('[type="range"], [type="color"]') && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

const typedIn = new WeakSet<EventTarget>();
/** A correction can leave the focus in the next gap's empty field, where there is nothing to take back but the correction (#459). */
const isFresh = (t: EventTarget | null) => t instanceof HTMLInputElement && !typedIn.has(t) && !t.value && t.closest("#cover") !== null;

const stepOf = (e: KeyboardEvent) => {
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) return "undo";
  return k === "z" || k === "y" ? "redo" : null;
};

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
      const step = stepOf(e);
      if (!step || e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
      const t = e.target;
      if (t instanceof HTMLTextAreaElement && t.closest("#model-pane") && canMiss()) stepIn(t, step);
      else if (!isTyping(t) || isFresh(t)) ({ undo, redo })[step]();
      else return;
      e.preventDefault();
    };
    const onInput = ({ target }: Event) => {
      if (!(target instanceof Element && target.closest("#cover, .board"))) return;
      typedIn.add(target);
      typedElsewhere();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("input", onInput);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("input", onInput);
    };
  }, [undo, redo]);
}
