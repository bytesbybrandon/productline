import { useState } from "react";
import { toast } from "sonner";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { writeLinkView } from "@/lib/model/link-view";
import { reportError } from "@/lib/report-error";
import { saveFile } from "@/lib/save-file";

/** What stands in the way of a copy: a project no link can hold, or a clipboard the page may not use. */
export type LinkProblem = { kind: "too-large" } | { kind: "by-hand"; url: string; about: string } | null;
const READ_MS = 10_000;

/**
 * "Copy link" (spec 084 User Story 1): the link goes to the clipboard, and a message says who can read it and what it leaves out.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(T) where T = the project's texts and positions
 * - Cyclomatic Complexity (CC): 6 in copy, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test; e2e share-links.spec.ts reaches each branch but the failed chunk; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useCopyLink(p: ProjectTab, v: ModelView) {
  const [dialog, setDialog] = useState<LinkProblem>(null);
  const file = async () => {
    try {
      const { projectFile } = await import("@/lib/project-files");
      const { name, text } = projectFile(p.record);
      saveFile(name, text, "application/json");
    } catch (error) {
      reportError(error, "the project file couldn't be made");
      toast.error("The project file could not be made. Check the connection and try again.", { duration: READ_MS });
    }
  };
  const copy = async () => {
    const link = p.share(writeLinkView(v, v.side === "architecture" ? v.side : null));
    // The menu keeps an empty model from getting here.
    if (!link.ok) return setDialog({ kind: "too-large" });
    const url = window.location.origin + window.location.pathname + link.hash;
    const left = !p.on && p.record.project?.architecture ? ` Architecture ${p.unreadable ? "cannot be read" : "is hidden"}, so the link leaves it out.` : "";
    const cut = link.long ? ` The link is ${url.length.toLocaleString("en")} characters long, and some apps cut long links; the project file is safer.` : "";
    const about = `Anyone with the link can read this project.${left}${cut}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch (error) {
      reportError(error, "the link couldn't be copied");
      return setDialog({ kind: "by-hand", url, about });
    }
    toast.success("Link copied.", { description: about, duration: READ_MS, action: link.long ? { label: "Project file", onClick: () => void file() } : undefined });
  };
  return { copy: () => void copy(), file: () => void file(), dialog, close: () => setDialog(null) };
}
