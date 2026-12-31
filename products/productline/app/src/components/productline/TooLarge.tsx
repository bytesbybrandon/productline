import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useDelete } from "@/hooks/use-delete";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab } from "@/hooks/use-project";
import { focusText } from "@/lib/focus-text";
import { inWords, type Large } from "@/lib/model/too-large";
import { ATTEMPTS, FILE } from "@/lib/words";

const button = "rounded-xl";

/**
 * In the place of a project so large that opening it stops the page for seconds: its size, its file, and the way in (#401).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(P) per render where P = saved projects
 * - Cyclomatic Complexity (CC): 5 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e too-large.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function TooLarge({ p, files, large }: { p: ProjectTab; files: ProjectFiles; large: Large }) {
  const { lines, size } = inWords(large);
  const { ask, dialog } = useDelete(p);
  // As in the projects menu, a practice attempt is deleted only in the app that owns it.
  const row = p.projects.find((x) => x.open && (ATTEMPTS || !x.practice));
  // The editor would take the focus here.
  const { focus, tookFocus } = p;
  useEffect(() => {
    if (!focus) return;
    focusText();
    tookFocus();
  }, [focus, tookFocus]);
  return (
    <section id="model" aria-labelledby="too-large" className="mx-auto w-full max-w-xl space-y-4 px-4 py-10 outline-none" data-testid="too-large">
      <h1 id="too-large" className="break-words text-xl font-semibold">
        {p.record.name} is very large
      </h1>
      <p className="text-sm">
        Its model has about <strong>{lines}</strong> ({size}). {p.saved ? "All of it is still saved in this browser." : "It came from a link and is not saved."}
      </p>
      <p className="text-sm text-muted-foreground">Opening it can stop this page for many seconds, and so can each key you type in it.</p>
      <div className="flex flex-col gap-2 pt-2 sm:flex-row">
        <Button className={button} onClick={files.projectFile}>
          Download {FILE}
        </Button>
        <Button variant="outline" className={button} onClick={p.openLarge}>
          Open it anyway
        </Button>
        {row && (
          <Button variant="outline" className={button} onClick={() => ask(row)}>
            Delete
          </Button>
        )}
      </div>
      {dialog}
    </section>
  );
}
