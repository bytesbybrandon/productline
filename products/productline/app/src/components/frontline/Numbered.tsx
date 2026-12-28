import { ModelLines } from "@/components/frontline/ModelLines";
import type { useLight } from "@/hooks/use-light";

// What frontline adds around the text's editor, on its own page and on productline's Screens side (spec 081, spec 086 FR-009).

type Light = ReturnType<typeof useLight>;

/** The line of the text the pointer is on. */
function lineUnder(e: React.PointerEvent): number {
  const box = e.target as HTMLElement;
  const { lineHeight, paddingTop } = getComputedStyle(box);
  return Math.floor((e.clientY - box.getBoundingClientRect().top - parseFloat(paddingTop) + box.scrollTop) / parseFloat(lineHeight)) + 1;
}

/** The editor over its line numbers and marks: on a screen, not covered, or just written by a correction. */
export function Numbered({ light, text, wrote, large = false, children }: { light: Light; text: string; wrote: number[]; large?: boolean; children: React.ReactNode }) {
  // The editor says where the caret is for some keys only, so these listen around it.
  const caret = (e: React.SyntheticEvent) => { if (e.target instanceof HTMLTextAreaElement) light.read(e.target); };
  return (
    <div className={`numbered${large ? " is-plain" : ""}`} onKeyUp={caret} onClick={caret} onFocus={caret} onPointerMove={(e) => { if (e.target instanceof HTMLTextAreaElement) light.point(lineUnder(e)); }}>
      <ModelLines text={text} count={light.count} runs={light.runs} wrote={wrote} />
      {children}
    </div>
  );
}

/** What the marks mean, and the way from the caret's line to its screen.
 *  The mock opens a screen by a click on its line; in an editor a click places the caret (spec 081 FR-022). */
export function LineKey({ place, off = false, onShow }: { place: Light["place"]; off?: boolean; onShow: (screen: string, state: string, at: { line: number }) => void }) {
  return (
    <>
      <p className="key"><span className="k k--ok" />on a screen <span className="k k--gap" />not covered</p>
      <button type="button" className="btn show" disabled={off || !place?.screen} title={place?.name} onClick={() => onShow(place!.screen!, place!.state!, { line: place!.line })}>
        Show {place?.name ?? "this line's screen"}
      </button>
    </>
  );
}
