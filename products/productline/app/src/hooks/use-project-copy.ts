import { createContext, useRef } from "react";
import { toast } from "sonner";
import type { Tell } from "@/copy/source";
import { useCopyForAi } from "@/hooks/use-copy-for-ai";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { MODEL_ONLY } from "@/lib/words";

const tell: Tell = (title, description, failed) => void (failed ? toast.error : toast.success)(title, { description, duration: 10_000 });

/** What opens the dialog that the page holds, or null during a practice attempt and while a large project waits for its question. */
export const Ask = createContext<(() => void) | null>(null);

/** The open project's copy, or none during a practice attempt, whose task it would solve (spec 100 FR-002). */
export function useProjectCopy(p: ProjectTab, v: ModelView) {
  const { practice, project, text } = p.record;
  const live = useRef(p);
  live.current = p;
  const copy = useCopyForAi(
    () => ({
      model: text,
      context: v.context?.shown,
      profile: v.profile,
      ...(!MODEL_ONLY && { architecture: p.on ? project?.architecture?.text : undefined, screens: p.screens, tokens: p.screens ? project?.screens?.tokens : undefined }),
    }),
    tell,
    // A finished attempt stays as it is.
    practice ? undefined : { now: () => live.current.record.text, take: (answer) => live.current.takeAnswer(answer) },
  );
  // A text that is held back because of its size is not read here either (#401).
  return p.large || (practice && practice.status !== "finished") ? null : copy;
}
