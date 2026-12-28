import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkipLink } from "@/components/SkipLink";
import { Logo } from "@/components/productline/Logo";
import { Workspace, type DocumentController } from "@/components/archline/Workspace";
import { AppToaster } from "@/components/AppToaster";
import { ArchMarks } from "@/components/productline/ArchMarks";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { CanvasNotices, LinkNotice, ProjectNotices } from "@/components/productline/ProjectNotices";
import { FileParts } from "@/components/productline/FileParts";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { ModelPage } from "@/components/model/ModelPage";
import { ScreensPage } from "@/components/productline/ScreensPage";
import { SideSwitch } from "@/components/productline/SideSwitch";
import { useChosen } from "@/hooks/use-chosen";
import { useChoice, useModelView, type ModelView } from "@/hooks/use-model-view";
import { useProjectFiles, type ProjectFiles } from "@/hooks/use-project-files";
import { useProject, type ProjectTab } from "@/hooks/use-project";
import "@/styles/productline.css";

const WORDMARK: [string, string] = ["product", "line"];
const HOME = "productline home";

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/**
 * The Model's side and the Screens side: the header with undo, the notices, and the text beside what is drawn from it
 * (spec 071 FR-021, spec 078 D6, spec 086).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the Model panel
 * - Cyclomatic Complexity (CC): 9, in the key handler, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e model-only.spec.ts, undo.spec.ts and layout.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function TextSide({ p, v, files }: { p: ProjectTab; v: ModelView; files: ProjectFiles }) {
  const [textHidden, setTextHidden] = useChoice("textHidden");
  const [full, setFull] = useState(false);
  const { undo, redo } = p;
  // While a flow is played or a screen is full, the Screens side takes the key.
  // Ctrl+Z outside a text field is the project's undo; inside the text box it is the browser's (spec 069 FR-021).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
  const side = { p, v, textless: textHidden === "on", onHide: (hide: boolean) => setTextHidden(hide ? "on" : "off") };
  return (
    <div className="model-alone min-h-[100dvh] bg-background">
      {/* The text may be hidden, and the address holds the project, so the link is followed here. */}
      <div
        onClick={(e) => {
          e.preventDefault();
          flushSync(() => setTextHidden("off"));
          document.getElementById("model")?.focus();
        }}
      >
        <SkipLink target="model">Skip to the model</SkipLink>
      </div>
      <header inert={full} className="flex h-14 items-center gap-2 border-b bg-card/90 px-3 sm:px-4">
        <Link to="/" aria-label={HOME} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo name={WORDMARK} />
        </Link>
        <ProjectBar p={p} v={v} files={files} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl" aria-label="Undo (Ctrl+Z)" onClick={undo} disabled={!p.canUndo}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl" aria-label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!p.canRedo}>
            <Redo2 className="h-4 w-4" />
          </Button>
        </div>
      </header>
      <AppToaster />
      <main>
        <div className="notices">
          <LinkNotice p={p} />
          <ProjectNotices p={p} />
        </div>
        {v.side === "screens" ? <ScreensPage key={p.serial} {...side} takeTokens={files.takeTokens} full={full} onFull={setFull} /> : <ModelPage key={p.serial} {...side} />}
      </main>
    </div>
  );
}

/**
 * productline's page: the Model's side or Screens', or Architecture's, archline's workspace with the Model as its first tab
 * (spec 071 FR-022, spec 078 D5).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the views
 * - Cyclomatic Complexity (CC): 2 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e layout.spec.ts reaches both; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Project = () => {
  const p = useProject();
  const v = useModelView(p);
  const files = useProjectFiles(p);
  // FR-017: the tab's title names the open project.
  const name = p.record.name;
  useEffect(() => {
    document.title = `${name} - productline`;
  }, [name]);
  // Beside the sides, because opening files can change the side.
  const page = (side: ReactNode) => (
    <>
      {side}
      <FileParts files={files} screens={v.side === "screens"} />
    </>
  );
  return page(v.side === "architecture" ? <ArchitectureSide p={p} v={v} files={files} /> : <TextSide p={p} v={v} files={files} />);
};

/** archline's workspace on the project, with the project's chosen name (spec 091 User Story 3). */
function ArchitectureSide({ p, v, files }: { p: ProjectTab; v: ModelView; files: ProjectFiles }) {
  const chosen = useChosen(p, v);
  const editor = useRef<EditorHandle>(null);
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
    <Workspace
      chosen={chosen}
      archFrame={(box, area) => (
        <ArchMarks area={area} text={p.archText} chosen={chosen}>
          {box}
        </ArchMarks>
      )}
      opensOn={v.archText ? "arch" : undefined}
      useDocument={() => controller}
      homeLabel={HOME}
      wordmark={WORDMARK}
      canvasNotice={
        <>
          <div className="space-y-2 px-4 pt-3">
            <LinkNotice p={p} />
            <SideSwitch v={v} />
          </div>
          <CanvasNotices p={p} />
        </>
      }
      projectBar={<ProjectBar p={p} v={v} files={files} tight="sm" />}
      modelPanel={
        <div className="flex grow flex-col space-y-4">
          {/* Below 1024 px this panel lies over the drawing and the switch above it. */}
          <div className="space-y-2 lg:hidden">
            <LinkNotice p={p} />
            <SideSwitch v={v} />
          </div>
          <ProjectNotices p={p} />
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
        </div>
      }
    />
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

export default Project;
