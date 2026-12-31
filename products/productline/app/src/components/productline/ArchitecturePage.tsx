import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Redo2, Undo2 } from "lucide-react";
import { SkipLink } from "@/components/SkipLink";
import { Logo } from "@/components/productline/Logo";
import { CopyButton } from "@/components/productline/CopyForAi";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ProductlineBar } from "@/components/productline/ProductlineBar";
import { CanvasNotices, LinkNotice, ProjectNotices, Unreadable } from "@/components/productline/ProjectNotices";
import { SidesFrame, SidesPanel } from "@/components/productline/SidesPanel";
import { SideSwitch } from "@/components/productline/SideSwitch";
import { Button } from "@/components/ui/button";
import { useArchitecture } from "@/hooks/use-architecture";
import { useDrawerWidth } from "@/hooks/use-drawer-width";
import { panelOpens, switchFocus, type ModelView } from "@/hooks/use-model-view";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab } from "@/hooks/use-project";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { HOME, WORDMARK } from "@/lib/words";

// Architecture (spec 071, spec 091 FR-033): what the page has at once, the header, the text and the switch, while archline's workspace loads after it.

export interface ArchitectureProps { p: ProjectTab; v: ModelView; files: ProjectFiles }
export type Held = React.RefObject<[number, number] | null>;

/** Under the header, over the full width: what a link brought, what became of the last save, the Context row, and the switch where the other sides have it. No panel lies over it. */
export const TopRow = ({ p, v, files, row }: ArchitectureProps & { row?: ReactNode }) => (
  <div className="flex shrink-0 flex-col gap-2 border-b px-4 pb-2 pt-2 lg:pt-4">
    <LinkNotice p={p} />
    <ProjectNotices p={p} files={files}>
      <Unreadable p={p} />
    </ProjectNotices>
    <div className="flex flex-col-reverse gap-2 md:flex-row md:gap-4">
      {/* The row's height from the start, so nothing moves when it comes. */}
      <div className="min-h-8 min-w-0 flex-1">{row}</div>
      <div className="self-end md:self-start">
        <SideSwitch v={v} />
      </div>
    </div>
  </div>
);

const PANEL = "relative hidden w-[min(var(--drawer-width),50vw)] shrink-0 flex-col bg-background";
const ICON = "h-9 w-9 shrink-0 rounded-xl max-xs:h-8 max-xs:w-8";

/** The workspace's frame before its code is here, each part where the workspace has it. Who types or stands on the switch goes on there. */
function Waiting({ p, v, files, held, failed, onRetry }: ArchitectureProps & { held: Held; failed: boolean; onRetry: () => void }) {
  useUndoKeys(p);
  const left = useDrawerWidth("left").width;
  const right = useDrawerWidth("right").width;
  // Without the workspace there is no button that opens it, and the text works on.
  const open = failed || panelOpens(v);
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
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background" data-testid="architecture-frame" data-details={v.unfolded || undefined}>
      <SkipLink target="diagram-region">Skip to diagram</SkipLink>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-card/90 px-3 max-xs:gap-1 max-xs:px-2 sm:px-4">
        <span className={ICON} />
        <Link to="/" aria-label={HOME} className="home-link is-tight rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo name={WORDMARK} />
        </Link>
        <ProductlineBar p={p} v={v} files={files} tight="sm" />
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
      <TopRow p={p} v={v} files={files} />
      <main className="relative flex min-h-0 flex-1">
        <h1 className="sr-only">Architecture</h1>
        {open && <aside
          aria-label="Model and design"
          style={{ "--drawer-width": `${left}rem` } as CSSProperties}
          className="absolute inset-y-0 left-0 z-20 flex w-drawer-overlay flex-col border-r bg-background md:flex-row lg:relative lg:z-auto lg:w-[min(var(--drawer-width),50vw)] lg:shrink-0"
        >
          {/* Where the workspace has its tabs: a bar, or on a phone a row. */}
          <div className="hidden w-tab-bar shrink-0 border-r md:block" />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="mt-3 min-h-[2.3125rem] shrink-0 px-4 md:mt-0 md:min-h-10 md:pt-3 lg:hidden">{says}</div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="flex min-h-full flex-col p-4">
                <CopyButton p={p} v={v} className="mb-2 self-start" />
                <ModelPanel p={p} className="model-panel-fill" />
              </div>
            </div>
          </div>
        </aside>}
        <section id="diagram-region" aria-label="Architecture" className="flex min-w-0 flex-1 flex-col outline-none" tabIndex={-1}>
          <CanvasNotices p={p} />
          <div className={open ? "hidden p-4 lg:block" : "p-4"}>{says}</div>
          <Under p={p} v={v} />
        </section>
        <div style={{ "--drawer-width": `${right}rem` } as CSSProperties} className={`${PANEL} border-l xl:flex`} />
      </main>
    </div>
  );
}

/**
 * The Architecture side: archline's workspace once its code is here, else the page's frame with the text (spec 091 FR-033).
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
  if (typeof side === "object") return <side.ArchitectureSide {...props} held={held} framed={framed} />;
  return <Waiting {...props} held={held} failed={side === "failed"} onRetry={retry} />;
}
