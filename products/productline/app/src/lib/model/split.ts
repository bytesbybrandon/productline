// Where the edge between the text and the drawing is, in percent of the page's width (spec 078 FR-030, FR-031).
export const SPLIT = { min: 20, max: 70, start: 38 };
/** On the Screens side three panes share the window, so the text starts at frontline's width (spec 086 FR-009). */
export const SCREENS_SPLIT = { min: 18, max: 45, start: 24 };
export type Range = typeof SPLIT;

/** A place the edge may have; what is not a number is read as the first one. */
export const splitOf = (percent: number, { min, max, start }: Range = SPLIT) => (Number.isFinite(percent) ? Math.round(Math.min(max, Math.max(min, percent))) : start);

/** Where a key puts the edge, or null when it is not one of the edge's keys. */
export function splitKey(key: string, shift: boolean, now: number, range: Range = SPLIT): number | null {
  const step = shift ? 10 : 2;
  const to: Record<string, number> = { ArrowLeft: now - step, ArrowRight: now + step, Home: range.min, End: range.max };
  return key in to ? splitOf(to[key], range) : null;
}
