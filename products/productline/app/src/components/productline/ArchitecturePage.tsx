import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Redo2, Undo2 } from "lucide-react";
import { AppToaster } from "@/components/AppToaster";
import { SkipLink } from "@/components/SkipLink";
import { Logo } from "@/components/productline/Logo";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { CanvasNotices, LinkNotice, ProjectNotices } from "@/components/productline/ProjectNotices";
import { SidesFrame, SidesPanel } from "@/components/productline/SidesPanel";
import { SideSwitch } from "@/components/productline/SideSwitch";
import { Button } from "@/components/ui/button";
import { useArchitecture } from "@/hooks/use-architecture";
import { useDrawerWidth } from "@/hooks/use-drawer-width";
import { switchFocus, type ModelView } from "@/hooks/use-model-view";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab } from "@/hooks/use-project";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { HOME, WORDMARK } from "@/lib/wordmark";

// Architecture (spec 071, spec 091 FR-033): what the page has at once, the header, the text and the switch, while archline's workspace loads after it.

export interface ArchitectureProps { p: ProjectTab; v: ModelView; files: ProjectFiles }
export type Held = React.RefObject<[number, number] | null>;

/** Over the drawing: what a link brought, the switch and the project's notices. */
export const CanvasTop = ({ p, v }: Omit<ArchitectureProps, "files">) => (
  <>
    <div className="space-y-2 px-4 pt-3">
      <LinkNotice p={p} />
      <SideSwitch v={v} />
    </div>
    <CanvasNotices p={p} />
  </>
);

/** The Model tab. Below 1024 px its panel lies over the drawing and the switch above it. */
export const ModelTab = ({ p, v, panel }: Omit<ArchitectureProps, "files"> & { panel: ReactNode }) => (
  <div className="flex grow flex-col space-y-4">
    <div className="space-y-2 lg:hidden">
      <LinkNotice p={p} />
      <SideSwitch v={v} />
    </div>
    <ProjectNotices p={p} />
    {panel}
  </div>
);

const PANEL = "relative hidden w-[min(var(--drawer-width),50vw)] shrink-0 flex-col bg-background";
const ICON = "h-9 w-9 shrink-0 rounded-xl max-xs:h-8 max-xs:w-8";

/** The workspace's frame before its code is here, each part where the workspace has it. Who types or stands on the switch goes on there. */
function Waiting({ p, v, files, held, failed, onRetry }: ArchitectureProps & { held: Held; failed: boolean; onRetry: () => void }) {
  useUndoKeys(p);
  const left = useDrawerWidth("left").width;
  const right = useDrawerWidth("right").width;
  useLayoutEffect(
    () => () => {
      const at = document.activeElement;
      if (at instanceof HTMLTextAreaElement) held.current = [at.selectionStart, at.selectionEnd];
      else if (at?.closest('[data-testid="side-switch"]')) switchFocus.asked = true;
    },
    [held],
  );
  const Under = failed ? SidesPanel : SidesFrame;
  const says = failed ? (
    <div role="alert" className="text-sm" data-testid="architecture-failed">
      <p>The architecture did not load. The text works without it.</p>
      <Button size="sm" className="mt-2 rounded-xl" onClick={onRetry}>
        Try again
      </Button>
    </div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      Loading the architecture.
    </p>
  );
  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background" data-testid="architecture-frame">
      <SkipLink target="diagram-region">Skip to diagram</SkipLink>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card/90 px-3 max-xs:gap-1 max-xs:px-2 sm:px-4">
        <span className={ICON} />
        <Link to="/" aria-label={HOME} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo name={WORDMARK} />
        </Link>
        <ProjectBar p={p} v={v} files={files} tight="sm" />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Button variant="ghost" size="icon" className={ICON} aria-label="Undo (Ctrl+Z)" onClick={p.undo} disabled={!p.canUndo}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className={ICON} aria-label="Redo (Ctrl+Shift+Z)" onClick={p.redo} disabled={!p.canRedo}>
            <Redo2 className="h-4 w-4" />
          </Button>
          <span className={ICON} />
          <span className={`${ICON} hidden sm:block`} />
          <span className={ICON} />
        </div>
      </header>
      <main className="relative flex min-h-0 flex-1">
        <aside
          aria-label="Model and design"
          style={{ "--drawer-width": `${left}rem` } as CSSProperties}
          className="absolute inset-y-0 left-0 z-20 flex w-drawer-overlay flex-col border-r bg-background lg:relative lg:z-auto lg:w-[min(var(--drawer-width),50vw)] lg:shrink-0"
        >
          {/* Where the workspace has its tabs. */}
          <div className="mt-3 min-h-[6.75rem] shrink-0 px-4">
            <div className="lg:hidden">{says}</div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col p-4">
              <ModelTab p={p} v={v} panel={<ModelPanel p={p} className="model-panel-fill" />} />
            </div>
          </div>
        </aside>
        <section id="diagram-region" aria-label="Architecture" className="flex min-w-0 flex-1 flex-col outline-none" tabIndex={-1}>
          <CanvasTop p={p} v={v} />
          <div className="hidden p-4 lg:block">{says}</div>
          <Under p={p} v={v} />
        </section>
        <div style={{ "--drawer-width": `${right}rem` } as CSSProperties} className={`${PANEL} border-l xl:flex`} />
      </main>
    </div>
  );
}

/**
 * The Architecture side: archline's workspace once its code is here, else the page's frame with the text (spec 091 FR-033).
 * The messages stand outside both, so that one with an Undo outlives the change.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(1) per render apart from the side
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e architecture-later.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ArchitecturePage(props: ArchitectureProps) {
  const [side, retry] = useArchitecture();
  const held: Held = useRef(null);
  const framed = useRef(typeof side !== "object").current;
  return (
    <>
      <AppToaster />
      {typeof side === "object" ? <side.ArchitectureSide {...props} held={held} framed={framed} /> : <Waiting {...props} held={held} failed={side === "failed"} onRetry={retry} />}
    </>
  );
}
