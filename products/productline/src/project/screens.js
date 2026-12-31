// The Screens part of a project (spec 086 FR-001): whether the side is shown, and the design tokens file as it was given.
// The screens themselves are in the model's text.

export const MAX_TOKENS = 400_000;

// Whether the text is a tokens file is frontline's to say, when the side opens (FR-003).
export const validScreens = (s) => Boolean(s) && typeof s === 'object' && typeof s.on === 'boolean'
  && (s.tokens === undefined || (typeof s.tokens === 'string' && s.tokens.length <= MAX_TOKENS));

/** The tokens file with its revision, which each change of it raises by one. A project saved before there was one has 0 (#637). */
export const tokensFile = (record) => ({ text: record.project?.screens?.tokens, rev: revOf(record.project?.screens) });
const revOf = (screens) => (Number.isInteger(screens?.rev) && screens.rev > 0 ? screens.rev : 0);

export const screensOn = (record) => record.project?.screens?.on === true;

const show = (record, on) => ({ ...record, project: { v: 1, ...record.project, screens: { ...record.project?.screens, on } } });
export const addScreens = (record) => show(record, true);
// `tokens` is the file's text, or null for none.
export const setTokens = (record, tokens) => {
  const { tokens: _was, ...screens } = record.project.screens;
  return { ...record, project: { ...record.project, screens: tokens === null ? screens : { ...screens, tokens } } };
};
export const hideScreens = (record) => (record.project?.screens ? show(record, false) : record);

const same = (a, b) => a?.on === b?.on && a?.tokens === b?.tokens;
const untouched = (b, n) => same(b, n) && Boolean(b) === Boolean(n);
// Whether a saved project `m` is the one of a link: a link that carries no Screens says nothing about it (FR-019), and none has a revision.
export const sameScreens = (m, s) => !s || same(m.project?.screens, s);

/**
 * The part to save: each field that this tab changed since `b`, its base, wins; the rest is as stored.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (once per save)
 * - Complexity: O(k) where k = the tokens file's length
 * - Cyclomatic Complexity (CC): see `npm run measure`; target <= 12
 * - Branch Coverage: test/screens.test.js reaches each branch; target >= 80%
 * - CRAP Score: threshold <= 15
 * - Caching: none
 */
export function mergeScreens(b, n, s) {
  if (untouched(b, n)) return s;
  // Undo of the first Add: what another tab saved since stays, hidden.
  if (!n) return !s || same(b, s) ? undefined : { ...s, on: false };
  const out = { ...(s ?? n) };
  for (const k of ['on', 'tokens']) if (n[k] !== b?.[k]) out[k] = n[k];
  if (out.tokens !== s?.tokens) out.rev = revOf(out) + 1;
  if (out.tokens === undefined) delete out.tokens;
  return out;
}
