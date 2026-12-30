import { useState } from "react";
import { toast } from "sonner";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { writeLinkView } from "@/lib/model/link-view";
import { placeAfter } from "@/lib/model/side";
import { reportError } from "@/lib/report-error";
import { MODEL_ONLY, FILE, FILE_BUTTON, THING } from "@/lib/words";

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
 * - Branch Coverage: not measured by node --test; e2e share-links.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useCopyLink(p: ProjectTab, v: ModelView, projectFile: () => void) {
  const [dialog, setDialog] = useState<LinkProblem>(null);
  const copy = async () => {
    const link = p.share(writeLinkView(v, v.side === "model" ? null : v.side) + placeAfter(v.side, p.place));
    // The menu keeps an empty model from getting here.
    if (!link.ok) return setDialog({ kind: "too-large" });
    const url = window.location.origin + window.location.pathname + link.hash;
    const left = !MODEL_ONLY && !p.on && p.record.project?.architecture ? ` Architecture ${p.unreadable ? "cannot be read" : "is hidden"}, so the link leaves it out.` : "";
    const cut = link.long ? ` The link is ${url.length.toLocaleString("en")} characters long, and some apps cut long links; the ${FILE} is safer.` : "";
    const about = `Anyone with the link can read this ${THING}.${left}${cut}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch (error) {
      reportError(error, "the link couldn't be copied");
      return setDialog({ kind: "by-hand", url, about });
    }
    toast.success("Link copied.", { description: about, duration: READ_MS, action: link.long ? { label: FILE_BUTTON, onClick: projectFile } : undefined });
  };
  return { copy: () => void copy(), dialog, close: () => setDialog(null) };
}
