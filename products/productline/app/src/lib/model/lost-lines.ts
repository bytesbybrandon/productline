// The lines of the `.arch` text that name something the model lacks (spec 091 FR-024), which every side's panel counts, folded too.
interface Found { rule: string; source?: { line?: number | null; endLine?: number | null } }
/** A line by its number, the last one of its statement, and how it is written. */
export interface LostLine { line: number; end: number; text: string }

/** Each such line once, also when it names two things that are gone. */
export function lostLines(diagnostics: Found[], text: string): LostLine[] {
  const lines = text.split("\n");
  const lost = new Map<number, LostLine>();
  for (const { rule, source } of diagnostics) {
    if (rule === "unknown-reference" && source?.line) lost.set(source.line, { line: source.line, end: source.endLine ?? source.line, text: lines[source.line - 1].trim() });
  }
  return [...lost.values()].sort((a, b) => a.line - b.line);
}
