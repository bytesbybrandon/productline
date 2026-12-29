import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { later } from "@/hooks/use-later";
import { panelFocus, switchFocus, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { lostLines } from "@/lib/model/lost-lines";
import type { Side as Name } from "@/lib/model/side";
import type { Stage } from "@/components/productline/OnScreens";
import "./sides-panel.css";

// The panel under the drawing of every side (spec 091 User Story 4): what the page has at once, the headings with their counts and the
// buttons that add a side; what each side says loads after it.

const useSays = later(() => import("@/components/productline/SidesSay"), "what the sides say couldn't be loaded");
type Says = ReturnType<typeof useSays>[0];

interface Props {
  p: ProjectTab;
  v: ModelView;
  /** The Screens side's own run of the engine, and how it shows a screen. */
  stage?: Stage;
}

interface PartProps {
  side: Name;
  name: string;
  asks: string;
  on: boolean;
  open: boolean;
  count?: number;
  /** Not there in a project that cannot be changed. */
  onAdd?: () => void;
  onHide?: () => boolean;
  children?: ReactNode;
}

/** One side's part. Its heading adds the side while the project lacks it, so that works folded too. */
function Part({ side, name, asks, on, open, count = 0, onAdd, onHide, children }: PartProps) {
  const head = useRef<HTMLElement>(null);
  // A control that went away with its press leaves the focus to the heading, also when that press changed the side.
  // It is asked for only once the side is hidden: after a No, the next redraw would take the focus from a menu or a text.
  useEffect(() => {
    if (panelFocus.asked !== side) return;
    panelFocus.asked = null;
    head.current?.focus();
  });
  const adds = !on && onAdd;
  return (
    <div className="sp-part" data-side={side} data-testid={`part-${side}`}>
      <h2>
        {adds ? (
          <button type="button" ref={head as React.RefObject<HTMLButtonElement>} className="sp-link" onClick={onAdd}>
            Add {name}
          </button>
        ) : (
          <span ref={head} tabIndex={-1}>{name}</span>
        )}
        {count > 0 && <span className="sp-flag">{count} to check</span>}
      </h2>
      <div className="sp-body" hidden={!open}>
        {on ? children : <p>{asks}{adds && " This side is blank until you add it."}</p>}
        {on && onHide && (
          <button type="button" className="sp-link" aria-label={`Hide from project: ${name}`} onClick={() => { if (onHide()) panelFocus.asked = side; }}>
            Hide from project
          </button>
        )}
      </div>
    </div>
  );
}

/** The panel, with what the sides say once that is here. */
function Panel({ p, v, stage, says, onRetry }: Props & { says: Says; onRetry?: () => void }) {
  const id = useId();
  const [missing, setMissing] = useState(0);
  const lost = p.on && p.opened ? lostLines(p.opened.diagnostics, p.archText) : [];
  const fixed = p.readOnly || !!p.unreadable;
  const add = (side: () => void) => (fixed ? undefined : () => { switchFocus.asked = true; side(); });
  const say = (asks: string, there: (s: Exclude<Says, string>) => ReactNode) => (
    <>
      {(!v.selected || typeof says !== "object") && <p>{asks}</p>}
      {typeof says === "object" && there(says)}
      {says === "failed" && (
        <p role="alert">
          What this side says did not load. <button type="button" className="sp-link" onClick={onRetry}>Try again</button>
        </p>
      )}
    </>
  );
  const part = { open: v.unfolded };
  return (
    <section className="sp text-xs" aria-label="What each side says" data-open={v.unfolded || undefined}>
      <Button variant="ghost" size="sm" className="sp-fold h-7 rounded-lg px-1.5 text-xs" aria-expanded={v.unfolded} aria-controls={id} aria-label="Details of what each side says" onClick={() => v.change({ unfolded: !v.unfolded })}>
        <ChevronDown aria-hidden="true" className="mr-1 h-4 w-4" />
        Details
      </Button>
      <div id={id} className="sp-parts" role="group" aria-label="The three sides" tabIndex={v.unfolded ? 0 : undefined}>
        <Part {...part} side="model" name="Model" asks="What does it do?" on>
          {say("What does it do? Choose a name to see what each side says about it.", (s) => v.selected && <s.ModelSays p={p} v={v} open={v.unfolded} />)}
        </Part>
        <Part {...part} side="architecture" name="Architecture" asks="How does it run?" on={p.on} count={lost.length} onAdd={add(p.addArchitecture)} onHide={fixed ? undefined : p.hideArchitecture}>
          {say("How does it run?", (s) => <s.ArchitectureSays p={p} v={v} lost={lost} fixed={fixed} />)}
        </Part>
        <Part {...part} side="screens" name="Screens" asks="What do people see?" on={p.screens} count={missing} onAdd={add(p.addScreens)} onHide={fixed ? undefined : p.hideScreens}>
          {say("What do people see?", (s) => v.selected && <s.ScreensSay p={p} v={v} stage={stage} onMissing={setMissing} />)}
        </Part>
      </div>
    </section>
  );
}

/** The panel before Architecture's own drawing is here, which comes first (spec 091 FR-034). */
export const SidesFrame = (props: Props) => <Panel {...props} says="waiting" />;

/**
 * The panel under the drawing: a part for each side with what it says about the chosen name, what there is to check in it, its
 * corrections, and "Add" or "Hide" (spec 091 FR-020 to FR-024).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(D + L) per render where D = diagnostics and L = lines of the `.arch` text
 * - Cyclomatic Complexity (CC): 1, 8 in Panel and 9 in Part, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e sides-panel.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function SidesPanel(props: Props) {
  const [says, retry] = useSays();
  return <Panel {...props} says={says} onRetry={retry} />;
}
