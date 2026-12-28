// The landing page's sentence as an eventline model (spec 094 User Story 2). Imports nothing, so the page loads no engine;
// test/landing-sentence.test.js reads what it writes with eventline itself.
export interface Blanks { who: string; does: string; fact: string }

const SMALL = /^(a|an|the|my|your|their)$/;
const cap = (word: string) => word[0].toUpperCase() + word.slice(1);
const pascal = (words: string[]) => words.map(cap).join("");

/** The words of a blank, or what to change in it. A name in eventline starts with a letter, and here every word does. */
function wordsOf(text: string): string[] | string {
  const words = text.toLowerCase().replace(/['’]/g, "").split(/[\s-]+/).filter(Boolean);
  if (!words.some((word) => !SMALL.test(word))) return "Put at least one word in this blank.";
  if (!words.every((word) => /^[a-z][a-z0-9]*$/.test(word))) return "Use only the letters a to z here, with numbers after them.";
  return words;
}

/**
 * The model that the filled sentence says, or the blank to change and why.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (page script, run on each key in the sentence)
 * - Complexity: O(W) where W = words in the blanks
 * - Cyclomatic Complexity (CC): 5 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured; test/landing.test.ts reaches each branch
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function modelOf(blanks: Blanks): { text: string } | { blank: keyof Blanks; wrong: string } {
  const read = {} as Record<keyof Blanks, string[]>;
  for (const blank of ["who", "does", "fact"] as const) {
    const words = wordsOf(blanks[blank]);
    if (typeof words === "string") return { blank, wrong: words };
    read[blank] = blank === "fact" ? words : words.filter((word) => !SMALL.test(word));
  }
  const { who, does: [verb, ...rest], fact } = read;
  const actor = pascal(who);
  const thing = rest.at(-1) ?? verb;
  const id = `${thing}Id`;
  const boundary = `${cap(thing)}(${id})`;
  return {
    text: `actor ${actor} { auth: session }
boundary ${boundary}

${actor} -> ${verb}${pascal(rest)}(${id}: id) in ${boundary}
  --[default]--> [${fact.join("-")} { ${id} }]
`,
  };
}

/** The address of the app with `text` open in it, as eventline's own #play= links have it. The text is ASCII. */
export const playLink = (app: string, text: string) => `${app}#play=${btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
