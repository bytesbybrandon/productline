import { useLayoutEffect, useState } from "react";
import { startSize, type Size } from "@/lib/frontline-view";

/**
 * The size the screens are drawn at: the picked one or the address's, else the one that suited the stage's width when the page opened
 * (spec 083 FR-017). Measured once, before the first paint, so that a resize never changes the size under a person.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 2 measured by ESLint's complexity rule, its effect 1; target <= 15
 * - Branch Coverage: e2e-frontline only; the choice is startSize's, under node --test; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useSize(picked: Size | null): Size {
  const [start, setStart] = useState<Size>("desktop");
  useLayoutEffect(() => {
    const stage = document.getElementById("stage")!;
    const { paddingLeft, paddingRight } = getComputedStyle(stage);
    setStart(startSize(stage.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)));
  }, []);
  return picked ?? start;
}
