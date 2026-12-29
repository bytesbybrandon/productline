// The one adapter over frontline's full design (spec 083): apart from frontline.ts, so the landing page does not load it.
// Type-strippable with no @/ import, so node --test runs it.
import { CSS, PLAIN, TOKENS, drawPage, drawScreen, human, readTokens, writeTokens } from "frontline-axi/design";
import type { Theme, Tokens } from "frontline-axi/design";
import type { Part } from "./frontline.ts";

export { CSS, TOKENS, drawPage, drawScreen, human, readTokens };
export type { Theme, Tokens };
const NAMES = TOKENS.length;
/** The plain theme as a file to start from. */
export const STARTER = writeTokens(PLAIN);

export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What a tokens file sets, in one line (spec 083 FR-009). */
export function setBy(read: Tokens): string {
  const changed = read.contrast.filter((c) => c.changed).length;
  const notes = [read.unused.count && `${read.unused.count} not used`, changed && `${many(changed, "color")} changed for contrast`].filter(Boolean);
  return [`tokens.json sets ${read.rows.filter((r) => r.from === "file").length} of ${NAMES} names`, ...notes].join(", ") + ".";
}

const onRow = (p: Part) => p.kind === "command" && p.row !== null;

/**
 * The parts of a screen in the order drawScreen draws them, each with the commands that are buttons on its rows (spec 080 FR-032).
 * test/frontline.test.js holds it to what the engine draws, for every fixture.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(p^2) where p = the screen's parts, a handful
 * - Cyclomatic Complexity (CC): 1 measured by ESLint's complexity rule, its callbacks at most 4; target <= 12
 * - Branch Coverage: 100% measured by node --test; target >= 80%
 * - CRAP Score: 4.0 measured; threshold <= 15
 * - Caching: none
 */
export function placed(parts: Part[]): { part: Part; acts: Part[] }[] {
  const own = parts.filter((p) => !onRow(p));
  return [...own.filter((p) => !p.aside), ...own.filter((p) => p.aside)].map((part) => {
    const acts = parts.filter((a) => a.kind === "command" && a.row?.list === part.name && a.row.line === part.line);
    // A command that two triggers put on the screen is one button.
    return { part, acts: [...new Map(acts.map((a) => [`${a.line} ${a.name}`, a])).values()] };
  });
}
