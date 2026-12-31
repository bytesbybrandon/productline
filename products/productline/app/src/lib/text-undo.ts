// WebKit keeps the undo steps of a field that is gone, in one list with the text's: each of them is a key press that does nothing.
let elsewhere = 0;
/** Something was typed in a field that goes away: one of a drawn screen or of the coverage panel. */
export const typedElsewhere = () => { elsewhere++; };
/** Whether the browser's own undo in the text can meet such a step. */
export const canMiss = () => elsewhere > 0;

/**
 * One step of the browser's undo or redo that changes this text, which has the focus.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (per undo key)
 * - Complexity: O(k) browser steps where k = the inputs typed in such fields
 * - Cyclomatic Complexity (CC): 3 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the browser's undo; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function stepIn(box: HTMLTextAreaElement, step: "undo" | "redo") {
  const was = box.value;
  for (let left = elsewhere; left >= 0 && box.value === was; left--) document.execCommand(step);
}
