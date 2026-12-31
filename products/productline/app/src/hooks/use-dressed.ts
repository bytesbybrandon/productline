import { useEffect, useState, type RefObject } from "react";
import { roomNow } from "@/hooks/use-peeling";
import { mayChange } from "@/lib/frontline-film";
import { reportError } from "@/lib/report-error";

export type Late = typeof import("@/components/frontline/landing/Dressed");
/** The design's code once it is there, and the sections that may show it. */
export interface Dressing { late: Late | null; first: boolean; wall: boolean }

/**
 * Loads the full design's code and font after the page is drawn, and decides once which sections change from the wireframe to it
 * (spec 076 FR-030, FR-031). If it can't load, the wireframes stay.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, once per visit)
 * - Complexity: O(1), with one read of the layout
 * - Cyclomatic Complexity (CC): 1 measured by ESLint's complexity rule, its callbacks 2; target <= 12
 * - Branch Coverage: e2e-frontline only; the decision is in frontline-film.ts, under node --test; target >= 80%
 * - CRAP Score: 2.0 at full coverage; threshold <= 15
 * - Caching: the loaded code, by the browser
 */
export function useDressed(root: RefObject<HTMLElement | null>): Dressing {
  const [dressing, setDressing] = useState<Dressing>({ late: null, first: false, wall: false });
  useEffect(() => {
    let here = true;
    Promise.all([import("@/components/frontline/landing/Dressed"), import("@/lib/frontline-font").then((font) => font.ready)]).then(([late]) => {
      if (!here) return;
      const get = (selector: string) => root.current!.querySelector<HTMLElement>(selector)!;
      // Under its film, and with nothing below it in view that another height would move.
      const covered = Number(get(".peel").style.getPropertyValue("--k")) < 0.9 && get(".act").getBoundingClientRect().bottom >= innerHeight;
      const ahead = get(".wall").getBoundingClientRect().top >= innerHeight;
      setDressing({ late, first: mayChange(roomNow(root.current!), covered), wall: mayChange(roomNow(root.current!), ahead) });
    }).catch((error) => reportError(error, "the full design did not load, so the landing page shows wireframes"));
    return () => { here = false; };
  }, [root]);
  return dressing;
}
