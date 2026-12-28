import { useEffect, useLayoutEffect, useRef } from "react";
import { Workspace, type DocumentController } from "@/components/archline/Workspace";
import { CanvasTop, ModelTab, type ArchitectureProps, type Held } from "@/components/productline/ArchitecturePage";
import { ArchMarks } from "@/components/productline/ArchMarks";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { SidesPanel } from "@/components/productline/SidesPanel";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { useChosen } from "@/hooks/use-chosen";
import { HOME, WORDMARK } from "@/lib/wordmark";

/**
 * Architecture in a project: archline's workspace with the Model as its first tab (spec 071 FR-022, spec 078 D5), and the project's chosen name (spec 091 User Story 3). It loads after the
 * page; `framed` says that the page's own frame stood here until now.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the workspace
 * - Cyclomatic Complexity (CC): 3 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e add-architecture.spec.ts and architecture-later.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ArchitectureSide({ p, v, files, held, framed }: ArchitectureProps & { held: Held; framed: boolean }) {
  const chosen = useChosen(p, v);
  const editor = useRef<EditorHandle>(null);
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
        chosen={chosen}
        archFrame={(box, area) => (
          <ArchMarks area={area} text={p.archText} chosen={chosen}>
            {box}
          </ArchMarks>
        )}
        opensOn={v.archText ? "arch" : undefined}
        selectsLine={v.archLine}
        onSelected={() => v.change({ archLine: null })}
        useDocument={() => controller}
        ownMessages={false}
        homeLabel={HOME}
        wordmark={WORDMARK}
        canvasNotice={<CanvasTop p={p} v={v} />}
        underCanvas={<SidesPanel p={p} v={v} />}
        projectBar={<ProjectBar p={p} v={v} files={files} tight="sm" />}
        modelPanel={
          <ModelTab
            p={p}
            v={v}
            panel={
              <>
                <Shows line={chosen.lit[0]} id={chosen.id} editor={editor} />
                <ModelPanel
                  p={p}
                  className="model-panel-fill"
                  editor={editor}
                  lit={chosen.lit}
                  litName={chosen.label}
                  soft={chosen.soft}
                  onCaret={() => chosen.atCaret(editor.current?.caret() ?? null)}
                />
              </>
            }
          />
        }
      />
    </div>
  );
}

/** Brings the chosen name's first line into view when the tab opens and when the name is chosen elsewhere than in this text. */
function Shows({ line, id, editor }: { line?: number; id: string | null; editor: React.RefObject<EditorHandle | null> }) {
  useEffect(() => {
    if (line && editor.current?.caret() === null) editor.current.reveal(line);
    // Only for another name: typing moves the lines too, and must not scroll the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return null;
}
