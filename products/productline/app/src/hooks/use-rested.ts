import { useCallback, useEffect, useRef } from "react";

// As long as a run of typing lasts after its last key (spec 091 FR-004).
const REST_MS = 2000;

export const NO_PROBLEMS = "No problems found.";

/**
 * Says what became of a text once nobody has typed in it for a while, and only when that is something else than before the typing (#496).
 * A text that comes by being opened is not typed, so what is wrong in it is not said. Returns what to call with each typed text.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 3 at most, counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e heard.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useRested(text: string, words: string, say: (words: string) => void) {
  const now = useRef({ text, words, say });
  now.current = { text, words, say };
  const before = useRef<string | null>(null); // the words when the typing began
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);
  return useCallback((typed: string) => {
    clearTimeout(rest.current);
    before.current ??= now.current.words;
    rest.current = setTimeout(() => {
      const { text, words, say } = now.current;
      // Another text was opened in the meantime.
      if (text === typed && words !== before.current) say(words);
      before.current = null;
    }, REST_MS);
  }, []);
}
