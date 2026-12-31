import { useEffect, useRef } from "react";

// As long as a run of typing lasts after its last key (spec 091 FR-004).
const REST_MS = 2000;

export const NO_PROBLEMS = "No problems found.";

/**
 * Says what became of a text once nobody has typed in it for a while, and only when that is something else than the last time (#496).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 2 at most, counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e heard.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useRested(text: string, words: string, say: (words: string) => void) {
  const now = useRef({ words, say });
  now.current = { words, say };
  const last = useRef({ text, words });
  useEffect(() => {
    if (last.current.text === text) return;
    const rest = setTimeout(() => {
      const { words, say } = now.current;
      const news = words !== last.current.words;
      last.current = { text, words };
      if (news) say(words);
    }, REST_MS);
    return () => clearTimeout(rest);
  }, [text]);
}
