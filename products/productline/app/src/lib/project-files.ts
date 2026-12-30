import { flushSync } from "react-dom";
import { toast } from "sonner";
import session from "eventline-app/session";
import zipper from "eventline-app/zip";
import { bringIn, type BroughtIn } from "productline-project/files";
import { switchFocus } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import type { FileReport } from "@/hooks/use-project-files";
import { storeDeps } from "@/lib/project-store";
import { saveFile } from "@/lib/save-file";

export type { BroughtIn };

// The code for files and zips, which the page loads when a file is asked for or dropped (spec 084 FR-043), or archline's design is brought in.
export { projectFile, cliFiles, readFiles, exportFiles, isJson, MAX_PROJECT_FILE } from "productline-project/files";
export const { acceptImport } = session;
/** Practice's prompts, whose words an export needs only when there is a finished attempt. */
export const loadPrompts = () => import("eventline-app/prompts").then((m) => m.default);
export const { zip } = zipper;

/**
 * Brings in the design saved in archline's app and shows its Architecture, or says why nothing came of it (spec 069 User Story 3).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(T) where T = the characters of the design and of the saved projects
 * - Cyclomatic Complexity (CC): 10 measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: not measured by node --test; e2e bring-in.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 15
 * - Caching: none
 */
export function bringDesignIn(p: ProjectTab, why: Record<string, string>, setReport: (report: FileReport) => void, projectFile: () => void) {
  if (!p.sure()) return;
  const shown = p.side === "architecture" && p.on;
  // The Architecture side has its own messages: it is there before the message is, and its switch takes the focus.
  const r = flushSync(() => {
    switchFocus.asked = !shown;
    return p.bringIn((store) => bringIn(store, storeDeps));
  });
  if (r?.ok) return void toast.success(r.added ? `The design from archline is now in ${r.record.name}.` : `${r.record.name} opened as a new project.`);
  switchFocus.asked = false;
  const failed = (about: string, more?: Partial<FileReport>) => setReport({ title: "The design was not brought in", about, lines: [], ...more });
  if (!r) return failed("What is on screen is not saved, and it would be lost. Download it first, then try again.", { download: projectFile });
  if (r.reason !== "archline-refused") return failed(`Nothing was changed: ${why[r.reason] ?? r.reason}.`);
  const { text } = r;
  if (text === null) return failed("It is no longer in this browser.");
  failed("archline cannot open its saved design. It is still there as it was.", { lines: [r.message], download: () => saveFile("archline.json", text, "application/json") });
}
