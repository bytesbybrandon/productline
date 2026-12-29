import { useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Edge } from "@/components/model/ModelPage";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { SidesPanel } from "@/components/productline/SidesPanel";
import { SideSwitch } from "@/components/productline/SideSwitch";
import { TextFiles } from "@/components/productline/TextFiles";
import { later } from "@/hooks/use-later";
import { switchFocus, useChoice, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import type { TokensTaker } from "@/hooks/use-project-files";
import { SCREENS_SPLIT, splitOf } from "@/lib/model/split";

// The Screens side (spec 086): what the page has at once, the text and the way back, while frontline's parts load after it.

const useSide = later(() => import("@/components/productline/ScreensSide"), "the screens couldn't be loaded");

export interface SideProps {
  p: ProjectTab;
  v: ModelView;
  textless: boolean;
  onHide: (hide: boolean) => void;
  takeTokens: TokensTaker;
  /** One screen fills the display, so the page's header is out of reach. */
  full: boolean;
  onFull: (full: boolean) => void;
}

/** The side's own line: its name and question, its controls, the switch and "Hide text". */
export function ScreensHead({ v, textless, onHide, out = false, inert, row, children }: Pick<SideProps, "v" | "textless" | "onHide"> & { out?: boolean; inert?: boolean; row?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mp-head sc-head" inert={inert}>
      <div className="sc-tools">
        <h1 className="text-sm font-semibold">Screens</h1>
        <p className="mp-asks text-xs text-muted-foreground">What do people see?</p>
        {children}
      </div>
      <div className="mp-does">
        {!out && (
          <Button variant="outline" size="sm" className="h-8 rounded-xl text-xs" onClick={() => onHide(!textless)}>
            {textless ? "Show text" : "Hide text"}
          </Button>
        )}
        <SideSwitch v={v} />
      </div>
      {!out && <div className="sc-where">{row}</div>}
    </div>
  );
}

/** The panes: the text with the edge to drag, and beside it whatever the side shows. `out` puts the text away without forgetting the choice. */
export function ScreensPanes({ textless, out = false, inert, className = "", text, children }: { textless: boolean; out?: boolean; inert?: boolean; className?: string; text: React.ReactNode; children: React.ReactNode }) {
  const [split, saveSplit] = useChoice("splitScreens");
  const percent = splitOf(split === null ? NaN : Number(split), SCREENS_SPLIT);
  const away = textless || out;
  return (
    <div className="fl">
      <div className={`model-page sc ${className}`} data-text={away ? "hidden" : "shown"} style={{ "--mp-text": `${percent}%` } as React.CSSProperties}>
        <section id="model" tabIndex={-1} aria-label="The model's text" className="mp-text" hidden={away} inert={inert}>
          <div id="model-pane" className="mp-fill">
            {text}
          </div>
        </section>
        {!away && !inert && <Edge value={percent} onChange={(n) => saveSplit(String(n))} controls="model" range={SCREENS_SPLIT} />}
        {children}
      </div>
    </div>
  );
}

type Held = React.RefObject<[number, number] | null>;

/** The side before its code is here. Who types or stands on the switch when it arrives goes on there. */
function Waiting({ p, v, textless, onHide, held, failed, onRetry }: Omit<SideProps, "full" | "onFull"> & { held: Held; failed: boolean; onRetry: () => void }) {
  useLayoutEffect(
    () => () => {
      const at = document.activeElement;
      if (at instanceof HTMLTextAreaElement) held.current = [at.selectionStart, at.selectionEnd];
      else if (at?.closest('[data-testid="side-switch"]')) switchFocus.asked = true;
    },
    [held],
  );
  return (
    <ScreensPanes textless={textless} text={<><TextFiles p={p} v={v} /><ModelPanel p={p} /></>}>
      <section aria-label="Screens" className="sc-main">
        <ScreensHead v={v} textless={textless} onHide={onHide} />
        {failed ? (
          <div role="alert" className="mp-note text-sm" data-testid="screens-failed">
            <p>The screens did not load. The text works without them.</p>
            <Button size="sm" className="mt-2 rounded-xl" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : (
          <p role="status" className="mp-note text-sm text-muted-foreground">
            Loading the screens.
          </p>
        )}
        <SidesPanel p={p} v={v} />
      </section>
    </ScreensPanes>
  );
}

/**
 * The Screens side: its code once it is here, else the text with why there are no screens (spec 086 FR-016).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(1) per render apart from the side
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e screens.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ScreensPage(props: SideProps) {
  const [side, retry] = useSide();
  const held: Held = useRef(null);
  if (typeof side === "object") return <side.ScreensSide {...props} held={held} />;
  return <Waiting {...props} held={held} failed={side === "failed"} onRetry={retry} />;
}
