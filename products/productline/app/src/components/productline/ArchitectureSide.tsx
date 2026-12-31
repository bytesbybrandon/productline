import { useLayoutEffect, useMemo, useRef } from "react";
import { Workspace, type DocumentController } from "@/components/archline/Workspace";
import { TopRow, type ArchitectureProps, type Held } from "@/components/productline/ArchitecturePage";
import { ArchMarks } from "@/components/productline/ArchMarks";
import { CopyButton } from "@/components/productline/CopyForAi";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ProductlineBar } from "@/components/productline/ProductlineBar";
import { CanvasNotices } from "@/components/productline/ProjectNotices";
import { SidesPanel } from "@/components/productline/SidesPanel";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { useChosen, useShowsName, type Chosen } from "@/hooks/use-chosen";
import { panelOpens } from "@/hooks/use-model-view";
import { useWhere } from "@/hooks/use-where";
import type { Drawable } from "@/lib/model/board-view";
import { modelName } from "@/lib/project";
import { homesOf, partOfView } from "@/lib/model/one-context";
import { HOME, WORDMARK } from "@/lib/words";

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
  const { shown, row, overview, starts } = useWhere(p, v, editor);
  const homes = useMemo(() => (p.names ? homesOf(p.names as Drawable) : null), [p.names]);
  // For display only: the document keeps archline's own name for a model that does not name its system, or renaming the project would be a step in the timeline (#476).
  const { view: drawn, record: { name } } = p;
  const view = useMemo(() => ({ ...drawn, sources: drawn.sources.map((s) => (modelName(s.text ?? "") === "Untitled" ? { ...s, name } : s)) }), [drawn, name]);
  const part = useMemo(() => (shown && homes ? { name: shown, view: partOfView(view, homes, shown) } : undefined), [shown, homes, view]);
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
    view,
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
    <div className={framed ? "contents [&_aside]:animate-none" : "contents"} data-details={v.unfolded || undefined}>
      <Workspace
        chosen={chosen}
        archFrame={(box, area) => (
          <ArchMarks area={area} text={p.archText} chosen={chosen}>
            {box}
          </ArchMarks>
        )}
        leftOpens={panelOpens(v)}
        onLeft={(textPanel) => v.change({ textPanel })}
        opensOn={v.archText ? "arch" : undefined}
        selectsLine={v.archLine}
        onSelected={() => v.change({ archLine: null })}
        useDocument={() => controller}
        ownMessages={false}
        homeLabel={HOME}
        wordmark={WORDMARK}
        underHeader={<TopRow p={p} v={v} files={files} row={row} />}
        canvasNotice={<CanvasNotices p={p} />}
        part={part}
        overview={overview}
        underCanvas={<SidesPanel p={p} v={v} />}
        projectBar={<ProductlineBar p={p} v={v} files={files} tight="sm" />}
        modelPanel={
          <>
            <Shows chosen={chosen} editor={editor} starts={starts} />
            <CopyButton p={p} v={v} className="mb-2 self-start" />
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
    </div>
  );
}

/** The Model tab is not always open, so this comes and goes with its text. */
function Shows(props: { chosen: Chosen; editor: React.RefObject<EditorHandle | null>; starts: () => number | undefined }) {
  useShowsName(props.chosen, props.editor, props.starts);
  return null;
}
