import { useEffect, useState } from "react";
import { reportError } from "@/lib/report-error";

/**
 * A hook for code that the page asks for after itself, once per page (spec 078 FR-003, spec 086 FR-016): what `fetch` gave, or that it is
 * waited for or failed, and a way to ask again.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (once per side opened)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e page.spec.ts and screens.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: what was fetched, for as long as the page is open
 */
export function later<T extends object>(fetch: () => Promise<T>, failed: string) {
  let loaded: T | null = null;
  return function useLater() {
    const [state, setState] = useState<T | "waiting" | "failed">(loaded ?? "waiting");
    useEffect(() => {
      if (state !== "waiting") return;
      let left = false;
      fetch().then(
        (got) => {
          loaded = got;
          if (!left) setState(got);
        },
        (error) => {
          reportError(error, failed);
          if (!left) setState("failed");
        },
      );
      return () => {
        left = true;
      };
    }, [state]);
    return [state, () => setState("waiting")] as const;
  };
}
