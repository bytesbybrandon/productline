import session from "eventline-app/session";
import zipper from "eventline-app/zip";
import { bringIn, type BroughtIn } from "productline-project/files";
import type { ProjectStore, StoreDeps } from "@/lib/project";
import { saveFile } from "@/lib/save-file";

export type { BroughtIn };

// The code for files and zips, which the page loads when a file is asked for or dropped (spec 084 FR-043), or archline's design is brought in.
export { projectFile, cliFiles, readFiles, exportFiles, isJson, MAX_PROJECT_FILE } from "productline-project/files";
export const { acceptImport } = session;
export const { zip } = zipper;

/**
 * Brings in the design saved in archline's app through `run`, which has the open project's say in it, and gives what to
 * tell the person: `done`, or a report of why nothing came of it (spec 069 User Story 3).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(T) where T = the characters of the design and the saved projects
 * - Cyclomatic Complexity (CC): 7 measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: not measured by node --test; e2e bring-in.spec.ts reaches each branch but the design that is gone; target >= 70%
 * - CRAP Score: 7.0 at full coverage; threshold <= 15
 * - Caching: none
 */
export function bringDesignIn(run: (bring: (store: ProjectStore) => BroughtIn) => BroughtIn | null, { parse }: StoreDeps, why: Record<string, string>) {
  const r = run((store) => bringIn(store, { parse }));
  if (r?.ok) return { done: r.added ? `The design from archline is now in ${r.record.name}.` : `${r.record.name} opened as a new project.` };
  const title = "The design was not brought in";
  if (!r) return { report: { title, about: "What is on screen is not saved, and it would be lost. Save it or download it first.", lines: [] } };
  if (r.reason !== "archline-refused") return { report: { title, about: `Nothing was changed: ${why[r.reason] ?? r.reason}.`, lines: [] } };
  const { text } = r;
  if (text === null) return { report: { title, about: "It is no longer in this browser.", lines: [] } };
  const download = () => saveFile("archline.json", text, "application/json");
  return { report: { title, about: "archline cannot open its saved design. It is still there as it was.", lines: [r.message], download } };
}
