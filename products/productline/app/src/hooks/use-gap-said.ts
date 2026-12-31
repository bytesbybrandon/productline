import { useState } from "react";
import type { Shown } from "@/lib/frontline";
import { elementAt } from "@/lib/frontline-lines";
import { idOf, statesOf, type Address } from "@/lib/frontline-view";
import { linesSaid, litLines } from "@/lib/model/board-lines";

interface Options {
  shown: Shown | null;
  /** The text now, and the one `shown` was read from. */
  text: string;
  from: string;
  /** The text is put away, so no marks are seen in it. */
  textless: boolean;
  ui: Pick<Address, "screen" | "state">;
  show: (screen: string, state: string, at: { line: number }) => void;
}

/**
 * Opens a gap's screen and says what that did: the screen, its state and the lines it marks in the text (#496). The words last until
 * another screen, another state or another text.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(n) per press in the text's length
 * - Cyclomatic Complexity (CC): 4 at most, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline and e2e-productline only; not measured by node --test, which does not run the app's hooks; target >= 70%
 * - CRAP Score: 4.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useGapSaid({ shown, text, from, textless, ui, show }: Options) {
  const [last, setLast] = useState({ words: "", text, screen: "", state: "" });
  const find = (screen: string, state: string, at: { line: number }) => {
    show(screen, state, at);
    const { drawn } = shown!;
    const on = drawn.find((s) => idOf(drawn, s) === screen)!;
    const part = elementAt(drawn, at.line);
    const lines = part && !textless ? linesSaid(litLines([[part.line, part.endLine]], text, from)) : "";
    setLast({ words: `${on.name}, state: ${statesOf(on).find((s) => s.id === state)?.label}. ${lines}`.trim(), text, screen, state });
  };
  const holds = last.text === text && last.screen === ui.screen && last.state === ui.state;
  return { find, words: holds ? last.words : "" };
}
