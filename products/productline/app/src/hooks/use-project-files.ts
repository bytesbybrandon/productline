import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import type { ProjectTab } from "@/hooks/use-project";
import { storeDeps } from "@/lib/project-store";
import { reportError } from "@/lib/report-error";
import { saveFile } from "@/lib/save-file";

const READ_MS = 10_000;
// acceptImport's own limit, for all but project files.
const MOST = 1_000_000;
const WHY: Record<string, string> = {
  empty: "it is empty",
  binary: "it is not text",
  "arch-alone": "a .arch file opens with the .dsl file of the same name",
  unreadable: "it is not a project file, a .dsl or .arch file, or archline's file",
  "archline-refused": "archline cannot open it",
  newer: "a newer productline made it",
  damaged: "its saved data is damaged",
  storage: "browser storage is full or blocked",
};
// Spec 086 FR-020: a tokens file is for the screens in sight, and never changes a side that is not.
const TOKENS = {
  away: "it is a design tokens file. Open Screens in a project you can change, and drop it there",
  many: "a project has one tokens file. Drop one of them alone",
  mixed: "it is a design tokens file. Drop it alone, once the project it is for is open",
};
const load = () => import("@/lib/project-files");

/** What a message is too short for: the files or projects something is wrong with. */
/** What the open Screens side does with a tokens file, and null while there is none that can take it. */
export type TokensTaker = RefObject<((files: File[]) => void) | null>;
export type FileReport = { title: string; about: string; lines: string[]; download?: () => void } | null;
export type ProjectFiles = ReturnType<typeof useProjectFiles>;

/** Gives a tokens file that came alone to the open Screens side, as it is on the disk; otherwise each comes back with why it was not opened. */
function giveTokens(files: File[], mixed: boolean, take: TokensTaker["current"]) {
  if (!files.length) return [];
  const why = mixed ? "mixed" : files.length > 1 ? "many" : "away";
  if (why !== "away" || !take) return files.map((f) => ({ file: f.name, reason: "tokens", message: TOKENS[why] }));
  take(files);
  return [];
}

/**
 * Projects as files, out and in, and the export of all of them (spec 084 User Stories 3 and 4).
 * Every action asks the tab for what is on screen when it runs, because a message's button can be pressed after more typing.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press or drop)
 * - Complexity: O(T) where T = the bytes of the files, or of every project for the export
 * - Cyclomatic Complexity (CC): 6 in open, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test; e2e project-files.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useProjectFiles(p: ProjectTab) {
  const takeTokens: TokensTaker = useRef(null);
  const input = useRef<HTMLInputElement>(null);
  const [report, setReport] = useState<FileReport>(null);
  /** Runs a job, and says that nothing came of it when it, or the loading of its code, fails. */
  const attempt = (what: string, job: () => Promise<void>) => () =>
    void job().catch((error: unknown) => {
      reportError(error, what);
      toast.error(`${what} Check the connection and try again.`, { duration: READ_MS });
    });

  const projectFile = attempt("The project file could not be made.", async () => {
    const { projectFile: make } = await load();
    const { record } = p.onScreen();
    const { name, text } = make(record);
    saveFile(name, text, "application/json");
    p.downloaded(record);
  });

  // Every press that nothing came of is answered, also the second one, when the page's own notice is there already.
  const { stopped } = p;
  useEffect(() => {
    if (stopped) toast.error(`${stopped.what}: ${stopped.why}.`, { description: "Download the project file to keep your work.", duration: READ_MS, action: { label: "Download", onClick: projectFile } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopped]);

  const textFiles = attempt("The text files could not be made.", async () => {
    const { cliFiles, zip } = await load();
    const files = cliFiles(p.onScreen().readable);
    const [{ name, text }] = files;
    if (files.length === 1) saveFile(name, text, "text/plain");
    else saveFile(name.replace(/dsl$/, "zip"), zip(files), "application/zip");
  });

  const exportAll = attempt("Nothing was exported.", async () => {
    const { exportFiles, zip } = await load();
    const { files, unreadable } = exportFiles(p.everyProject());
    saveFile("productline-projects.zip", zip(files), "application/zip");
    p.exported();
    if (!unreadable.length) return void toast.success("Every project is in productline-projects.zip.", { description: "To bring them back, unpack it and open the files in its projects folder.", duration: READ_MS });
    setReport({
      title: "Exported, with something to know",
      about: "Every project is in productline-projects.zip. This productline cannot read all of these, so their project files hold the data as it is stored, and their models are in the text folder.",
      lines: unreadable,
    });
  });

  const open = (chosen: File[]) =>
    attempt("The files could not be opened.", async () => {
      const { acceptImport, readFiles, isJson, MAX_PROJECT_FILE } = await load();
      const mostOf = (name: string) => (isJson(name) ? MAX_PROJECT_FILE : MOST);
      const why = (w: { file: string; reason: string }) => (w.reason === "too-large" ? `it is over ${isJson(w.file) ? 16 : 1} MB` : (WHY[w.reason] ?? w.reason));
      const read = await Promise.all(
        chosen.map(async (f) => {
          // A file that cannot be read, such as a folder, counts as empty.
          // One byte more than is taken, so a file of any size is refused without being read whole.
          const bytes = await f.slice(0, mostOf(f.name) + 1).arrayBuffer().catch(() => new ArrayBuffer(0));
          return { file: f.name, ...acceptImport(f.name, new Uint8Array(bytes), mostOf(f.name)) };
        }),
      );
      const { opened, refused, tokens } = readFiles(read.flatMap((r) => (r.ok ? [{ name: r.file, text: r.text }] : [])), { parse: storeDeps.parse });
      if (opened.length && !p.sure()) return;
      // Opening can change the side, and each side has its own messages: the new one is there before the message is.
      const kept = opened.length ? flushSync(() => p.addProjects(opened.map((o) => o.record))) : [];
      if (!kept) return setReport({ title: "The files were not opened", about: "What is on screen is not saved, and it would be lost. Download it first, then open them again.", lines: [], download: projectFile });
      const added = opened.filter((_, i) => kept[i]);
      const lost = opened.filter((_, i) => !kept[i]).map(({ file }) => ({ file, reason: "storage" }));
      if (added.length) toast.success(added.length === 1 ? `${added[0].record.name || "The project"} opened as a new project.` : `${added.length} projects opened.`);
      const wrong: { file: string; reason: string; message?: string }[] = [...read.flatMap((r) => (r.ok ? [] : [r])), ...refused, ...lost, ...giveTokens(chosen.filter((f) => tokens.includes(f.name)), opened.length > 0, takeTokens.current)];
      if (wrong.length)
        setReport({
          title: wrong.length === 1 ? "A file was not opened" : `${wrong.length} files were not opened`,
          about: added.length ? `${added.length === 1 ? "One project was" : `${added.length} projects were`} opened.` : "No project was opened.",
          lines: wrong.map((w) => `${w.file}: ${w.message ?? why(w)}`),
        });
    })();

  const bringIn = attempt("The design was not brought in.", async () => (await load()).bringDesignIn(p, WHY, setReport, projectFile));

  return { input, takeTokens, projectFile, textFiles, exportAll, bringIn, open, choose: () => input.current?.click(), report, close: () => setReport(null) };
}
