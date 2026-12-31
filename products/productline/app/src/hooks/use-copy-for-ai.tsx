import { useState, type ReactNode } from "react";
import type { Source, Taker, Tell } from "@/copy/source";
import { reportError } from "@/lib/report-error";

/** What was pressed, or the button of the menu that it was in: where the focus goes back to. */
function pressed() {
  const at = document.activeElement as HTMLElement | null;
  const menu = at?.closest("[role=menu]")?.getAttribute("aria-labelledby");
  const from = menu ? document.getElementById(menu) : at;
  // A side that arrived meanwhile has a button of its own, and on a phone the menu; what is out of sight takes no focus.
  return { focus: () => (from?.isConnected ? [from] : document.querySelectorAll<HTMLElement>("[data-testid=projects-menu], [data-use-ai]")).forEach((x) => x.focus()) };
}

/**
 * "Copy for your AI", or "Use your AI" where the answer can be taken back (spec 100): the press takes the texts as they are typed now, and only then loads the dialog, with the guide and the tasks.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 counted by hand; target <= 12
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e copy-for-ai.spec.ts reaches both; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useCopyForAi(source: () => Source, tell: Tell, taker?: Taker): { ask: () => void; dialog: ReactNode } {
  const [dialog, setDialog] = useState<ReactNode>(null);
  const ask = () => {
    const now = source();
    const from = pressed();
    import("@/copy/CopyDialog").then(
      ({ CopyDialog }) => setDialog(<CopyDialog source={now} taker={taker} tell={tell} from={from} onClose={() => setDialog(null)} />),
      (error) => {
        reportError(error, "the copy for an AI couldn't be loaded");
        tell("This part did not load.", "Try again when you are online.", true);
      },
    );
  };
  return { ask, dialog };
}
