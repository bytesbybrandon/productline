import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { PanelLeft, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SkipLink } from "@/components/SkipLink";
import { Logo } from "@/components/productline/Logo";
import { LinkNotice, ProjectNotices } from "@/components/productline/ProjectNotices";
import { TooLarge } from "@/components/productline/TooLarge";
import { useChoice } from "@/hooks/use-model-view";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab } from "@/hooks/use-project";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { focusText } from "@/lib/focus-text";
import { cn } from "@/lib/utils";
import { HOME, HOME_HREF, WORDMARK } from "@/lib/words";

const homeLook = "home-link rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface Props {
  p: ProjectTab;
  files: ProjectFiles;
  bar: ReactNode;
  /** What this app says among the notices. */
  notices?: ReactNode;
  /** The drawing covers the page, so the header is out of reach. */
  full?: boolean;
  children: (textless: boolean, onHide: (hide: boolean) => void) => ReactNode;
}

/**
 * A page with a text beside what is drawn from it: the header with undo, the notices, and that side
 * (spec 071 FR-021, spec 078 D6, spec 086). productline's Model and Screens sides and eventline's app are such pages (spec 099).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the side
 * - Cyclomatic Complexity (CC): 6 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e model-only.spec.ts, undo.spec.ts, layout.spec.ts and too-large.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function TextPage({ p, files, bar, notices, full = false, children }: Props) {
  const [textHidden, setTextHidden] = useChoice("textHidden");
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
          focusText();
        }}
      >
        <SkipLink target="model">Skip to the model</SkipLink>
      </div>
      <header inert={full && !p.large} className="flex h-14 items-center gap-2 border-b bg-card/90 px-3 max-xs:gap-1 max-xs:px-2 sm:px-4">
        {/* Where Architecture has the button of its own panel. */}
        {!p.large && (
          <Button variant="ghost" size="icon" className={cn("pane-toggle h-9 w-9 shrink-0 rounded-xl max-xs:h-8 max-xs:w-8", !textless && "bg-accent text-accent-foreground")} aria-label={toggle} title={toggle} onClick={() => onHide(!textless)}>
            <PanelLeft className="h-4 w-4" />
          </Button>
        )}
        {HOME_HREF ? (
          <a href={HOME_HREF} aria-label={HOME} className={homeLook}>
            <Logo name={WORDMARK} />
          </a>
        ) : (
          <Link to="/" aria-label={HOME} className={homeLook}>
            <Logo name={WORDMARK} />
          </Link>
        )}
        {bar}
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
          <ProjectNotices p={p} files={files}>
            {notices}
          </ProjectNotices>
        </div>
        {p.large ? <TooLarge key={p.serial} p={p} files={files} large={p.large} /> : children(textless, onHide)}
      </main>
    </div>
  );
}
