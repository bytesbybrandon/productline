import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab, Refusal } from "@/hooks/use-project";
import { ATTEMPTS, FILE, NOT_HERE, THING } from "@/lib/words";

const PART_NAMES = { model: "the model", architecture: "the architecture text", screens: "the tokens file", positions: "the positions" };
const box = "rounded-xl border px-3 py-2 text-sm";
const errorBox = `${box} border-destructive/30 bg-[var(--al-error-bg)] text-destructive`;
export const infoBox = `${box} border-primary/30 bg-accent/50 text-accent-foreground`;

/**
 * What the diagram says about the text: behind the model while the text does not draw, and the positions that
 * name nothing drawn (spec 071 FR-031 to FR-033, research R5); the lines that do stand in the panel (spec 091 FR-027). The workspace says when it is behind the `.arch` text.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(D) per render where D = diagnostics; the hook parses the text for the error once per pause
 * - Cyclomatic Complexity (CC): 6 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e follow.spec.ts and edges.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function CanvasNotices({ p }: { p: ProjectTab }) {
  const o = p.opened;
  if (!o) return null;
  const unplaced = o.ok ? o.unplaced : [];
  return (
    <div className="space-y-2 px-4 pt-3 empty:hidden" data-testid="canvas-notices">
      {p.behind && (
        <p role="status" className={infoBox} data-testid="behind">
          Behind the model{p.shown ? ": the diagram shows the last text that drew." : "."}
          <span className="mt-1 block font-mono text-xs">{p.behind}</span>
        </p>
      )}
      {unplaced.length > 0 && (
        <p role="status" className={infoBox} data-testid="unplaced">
          Kept, though they name nothing in the diagram: {unplaced.join("; ")}
        </p>
      )}
    </div>
  );
}

const REFUSED: Record<Refusal, string> = {
  damaged: "That link is damaged, so it could not be opened. It may have been cut off on the way.",
  "too-large": "That link is over 1 MB, so it was not opened.",
  unsaved: "The link was not opened, because what is on screen is not saved.",
};

/** A draft that came from a link, and why a link was not opened (spec 084 User Story 2). */
export function LinkNotice({ p }: { p: ProjectTab }) {
  if (!p.fromLink && !p.refused) return null;
  const { name } = p.record;
  const namesake = p.projects.some((x) => x.name === name && !x.practice);
  return (
    <div className="space-y-2 break-words">
      {p.refused && (
        <div role="alert" className={errorBox} data-testid="link-refused">
          <p>{REFUSED[p.refused]}</p>
          {p.biggerPage && (
            <p>
              <a className="underline" href={p.biggerPage}>
                Open it in the editor on eventline's page
              </a>
              , which has no limit.
            </p>
          )}
          <Button size="sm" variant="outline" className="mt-2 rounded-xl" onClick={p.dismissRefused}>
            OK
          </Button>
        </div>
      )}
      {/* The page of a model that is too large says it itself. */}
      {p.fromLink && !p.large && (
        <div role="status" className={infoBox} data-testid="from-link">
          <p>
            This {THING} came from a link and is not saved.
            {namesake && ` A ${THING} named ${name} is already here; saving keeps both.`}
          </p>
          <Button size="sm" className="mt-2 rounded-xl" onClick={() => p.save() && toast.success(`${name} saved.`)}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The outcome of every store result (spec 071 FR-044, data-model.md Notices), and the read-only and unreadable cases.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 9 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e store-results.spec.ts and tabs.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ProjectNotices({ p, files, children }: { p: ProjectTab; files: ProjectFiles; children?: ReactNode }) {
  const n = p.notice;
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <div className="space-y-2 empty:hidden" data-testid="project-notices">
      {n?.kind === "storage" && (
        <div role="alert" className={errorBox} data-testid="notice-storage">
          <p>Browser storage is full or blocked, so nothing can be saved. Your text is only in this tab. Download the {FILE} to keep it.</p>
          <Button size="sm" className="mt-2 rounded-xl" onClick={files.projectFile}>
            Download {FILE}
          </Button>
        </div>
      )}
      {n?.kind === "deleted" && (
        <div role="alert" className={errorBox} data-testid="notice-deleted">
          <p>This {THING} was deleted in another tab. What is on screen is not saved.</p>
          <Button size="sm" className="mt-2 rounded-xl" onClick={p.saveAsNew}>
            Save as a new {THING}
          </Button>
        </div>
      )}
      {n?.kind === "practice" && (
        <div role="status" className={infoBox} data-testid="notice-practice">
          <p>That {THING} could not be opened here: {NOT_HERE}. This is a new {THING}.</p>
          <Button size="sm" variant="outline" className="mt-2 rounded-xl" onClick={p.dismiss}>
            OK
          </Button>
        </div>
      )}
      {p.readOnly && !ATTEMPTS && (
        <p role="status" className={infoBox} data-testid="notice-read-only">
          This is a finished practice attempt, which eventline's app owns. It is shown read-only, and nothing here is saved.
        </p>
      )}
      {children}

      <AlertDialog open={n?.kind === "conflict"}>
        <AlertDialogContent
          className="rounded-2xl"
          data-testid="conflict-dialog"
          // The dialog can open while someone types, so Enter must be on the answer that loses nothing.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            keep.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Another tab changed this {THING}</AlertDialogTitle>
            <AlertDialogDescription>
              This tab and another one both changed {n?.kind === "conflict" ? n.parts.map((x) => PART_NAMES[x]).join(" and ") : "it"}.
              Keep this tab's version, and the other one is saved as a new {THING}; or load the other one, and this tab's
              changes are dropped.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl" onClick={p.loadTheirs}>
              Load the other one
            </AlertDialogCancel>
            <AlertDialogAction ref={keep} className="rounded-xl" onClick={p.keepMine}>
              Keep this tab's version
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** An Architecture that cannot be read, and the way out of it. Only productline shows it, among the notices (spec 099). */
export function Unreadable({ p }: { p: ProjectTab }) {
  const [discarding, setDiscarding] = useState(false);
  return (
    <>
      {p.unreadable && (
        <div role="alert" className={errorBox} data-testid="notice-unreadable">
          <p>
            {p.unreadable === "newer"
              ? "This project's Architecture was saved by a newer productline, so it cannot be read here."
              : "This project's Architecture is damaged, so it cannot be read."}{" "}
            The model is unchanged. Download it first if you want to keep it.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="rounded-xl" onClick={p.downloadUnreadable}>
              Download the project
            </Button>
            <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setDiscarding(true)}>
              Discard the unreadable part
            </Button>
          </div>
        </div>
      )}
      <AlertDialog open={discarding} onOpenChange={setDiscarding}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Discard the unreadable part?</AlertDialogTitle>
            <AlertDialogDescription>
              The model stays as it is. The Architecture saved with it is removed, and this cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl" onClick={p.discardUnreadable}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
