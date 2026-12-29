import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { PanelLeft, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkipLink } from "@/components/SkipLink";
import { Logo } from "@/components/productline/Logo";
import { AppToaster } from "@/components/AppToaster";
import { ArchitecturePage } from "@/components/productline/ArchitecturePage";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { LinkNotice, ProjectNotices } from "@/components/productline/ProjectNotices";
import { FileParts } from "@/components/productline/FileParts";
import { ModelPage } from "@/components/model/ModelPage";
import { ScreensPage } from "@/components/productline/ScreensPage";
import { useArchitecture } from "@/hooks/use-architecture";
import { useChoice, useModelView, type ModelView } from "@/hooks/use-model-view";
import { useProjectFiles, type ProjectFiles } from "@/hooks/use-project-files";
import { useProject, type ProjectTab } from "@/hooks/use-project";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { cn } from "@/lib/utils";
import { HOME, WORDMARK } from "@/lib/wordmark";
import "@/styles/productline.css";

/**
 * The Model's side and the Screens side: the header with undo, the notices, and the text beside what is drawn from it
 * (spec 071 FR-021, spec 078 D6, spec 086).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the Model panel
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e model-only.spec.ts, undo.spec.ts and layout.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function TextSide({ p, v, files }: { p: ProjectTab; v: ModelView; files: ProjectFiles }) {
  const [textHidden, setTextHidden] = useChoice("textHidden");
  const [full, setFull] = useState(false);
  const { undo, redo } = p;
  useUndoKeys(p);
  const textless = textHidden === "on";
  const onHide = (hide: boolean) => setTextHidden(hide ? "on" : "off");
  const toggle = textless ? "Show text" : "Hide text";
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
      <header inert={full} className="flex h-14 items-center gap-2 border-b bg-card/90 px-3 max-xs:gap-1 max-xs:px-2 sm:px-4">
        {/* Where Architecture has the button of its own panel. */}
        <Button variant="ghost" size="icon" className={cn("pane-toggle h-9 w-9 shrink-0 rounded-xl max-xs:h-8 max-xs:w-8", !textless && "bg-accent text-accent-foreground")} aria-label={toggle} title={toggle} onClick={() => onHide(!textless)}>
          <PanelLeft className="h-4 w-4" />
        </Button>
        <Link to="/" aria-label={HOME} onClick={(e) => { if (!p.sure()) e.preventDefault(); }} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
      <main>
        <div className="notices">
          <LinkNotice p={p} />
          <ProjectNotices p={p} files={files} />
        </div>
        {v.side === "screens" ? <ScreensPage key={p.serial} p={p} v={v} textless={textless} onHide={onHide} takeTokens={files.takeTokens} full={full} onFull={setFull} /> : <ModelPage key={p.serial} p={p} v={v} textless={textless} />}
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
  // The first press on Architecture should not wait for its code. Safari has no idle callback.
  useEffect(() => void (window.requestIdleCallback ?? setTimeout)(useArchitecture.ahead), []);
  // FR-017: the tab's title names the open project.
  const name = p.record.name;
  useEffect(() => {
    document.title = `${name} - productline`;
  }, [name]);
  // Beside the sides, because opening files can change the side, and a message with an Undo outlives that.
  const page = (side: ReactNode) => (
    <>
      <AppToaster />
      {side}
      <FileParts files={files} screens={v.side === "screens"} />
    </>
  );
  if (v.side !== "architecture") return page(<TextSide p={p} v={v} files={files} />);
  return page(<ArchitecturePage p={p} v={v} files={files} />);
};

export default Project;
