import { useLayoutEffect } from "react";
import { Workspace, type DocumentController } from "@/components/archline/Workspace";
import { CanvasTop, ModelTab, type ArchitectureProps, type Held } from "@/components/productline/ArchitecturePage";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { HOME, WORDMARK } from "@/lib/wordmark";

/**
 * Architecture in a project: archline's workspace with the Model as its first tab (spec 071 FR-022, spec 078 D5). It loads after the
 * page; `framed` says that the page's own frame stood here until now.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the workspace
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e add-architecture.spec.ts and architecture-later.spec.ts reach both; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ArchitectureSide({ p, v, files, held, framed }: ArchitectureProps & { held: Held; framed: boolean }) {
  // Who typed while this code was on its way types on.
  useLayoutEffect(() => {
    const box = held.current && document.querySelector<HTMLTextAreaElement>('[data-testid="model-text"]');
    if (!box) return;
    box.focus();
    box.setSelectionRange(...held.current!);
    held.current = null;
  }, [held]);
  const controller: DocumentController = {
    doc: p.doc,
    view: p.view,
    stats: p.stats,
    commit: p.commit,
    archText: p.archText,
    archProblem: p.archProblem,
    typeArch: p.typeArch,
    leaveArch: p.leaveArch,
    undo: p.undo,
    redo: p.redo,
    canUndo: p.canUndo,
    canRedo: p.canRedo,
    // The project bar says when storage fails, so the header's own badge stays away (spec 074 FR-008).
    storageOk: true,
  };
  return (
    // The panels stood in the frame already, so they do not slide in again.
    <div className={framed ? "contents [&_aside]:animate-none" : "contents"}>
      <Workspace
        useDocument={() => controller}
        ownMessages={false}
        homeLabel={HOME}
        wordmark={WORDMARK}
        canvasNotice={<CanvasTop p={p} v={v} />}
        projectBar={<ProjectBar p={p} v={v} files={files} tight="sm" />}
        modelPanel={<ModelTab p={p} v={v} />}
      />
    </div>
  );
}
