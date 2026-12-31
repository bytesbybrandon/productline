import { createContext, useContext, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { focusFirst } from "@/lib/keep-focus";

const Opener = createContext<RefObject<Element | null>>({ current: null });

/** What has the focus now; for an item of a menu, which goes away with it, the button of that menu. */
function openerNow() {
  const at = document.activeElement;
  const menu = at?.closest("[role=menu]");
  return menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : at;
}

// When what opened the dialog went with what was confirmed: the projects menu, or the drawing of archline.
const INSTEAD = '[data-testid="projects-menu"], #diagram-region';

/**
 * Remembers what opened a dialog. The dialogs open by state and have no trigger of their own, so Radix gives the focus back to nothing (#496).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(1) per opening and closing
 * - Cyclomatic Complexity (CC): 5 at most, in useFocusBack's handler, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e focus-back.spec.ts of archline and productline reach each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function RemembersOpener({ open, children }: { open?: boolean; children: ReactNode }) {
  const opener = useRef<Element | null>(null);
  // Before the dialog takes the focus, which it does in an effect.
  useLayoutEffect(() => {
    if (open) opener.current = openerNow();
  }, [open]);
  return <Opener.Provider value={opener}>{children}</Opener.Provider>;
}

/** For a dialog's `onCloseAutoFocus`: its own wish first, and nothing more when the focus is already somewhere. */
export function useFocusBack(own?: (e: Event) => void) {
  const opener = useContext(Opener);
  return (e: Event) => {
    own?.(e);
    if (e.defaultPrevented || !opener.current) return;
    e.preventDefault();
    if (document.activeElement === document.body) focusFirst(opener.current, INSTEAD);
  };
}
