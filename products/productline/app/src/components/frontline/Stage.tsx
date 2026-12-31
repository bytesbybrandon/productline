import { useEffect, useMemo, useRef } from "react";
import type { Look } from "@/hooks/use-look";
import type { Play } from "@/hooks/use-play";
import type { Part, Screen, Shown as Result } from "@/lib/frontline";
import { gapsByScreen } from "@/lib/frontline-fix";
import { idOf, statesOf, type Address, type Size } from "@/lib/frontline-view";
import { CSS } from "@/lib/frontline-design";
import { Board } from "@/components/frontline/Board";
import { Pick } from "@/components/frontline/Pick";
import { NoScreen, PlayBar } from "@/components/frontline/Play";
import { WholePage } from "@/components/frontline/Design";

// The screens' stage, shared by frontline's page and the Screens side of productline (spec 086).

interface Bar {
  shown: Result | null;
  ui: Address;
  size: Size;
  full: boolean;
  onShow: (screen: string | null, state?: string) => void;
  /** The ids of the only screens to show; every screen without it (spec 091 FR-031). */
  only?: Set<string>;
}

/** The screens to show, each with its id among all of them. */
const screensIn = (shown: Result | null, only?: Set<string>) => (shown?.drawn ?? []).filter((s) => !only || only.has(idOf(shown!.drawn, s)));

/**
 * The stage's tabs (All screens, one per screen with its gap count, the engine's page), the size pick and Full screen.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(s) per render where s = screens
 * - Cyclomatic Complexity (CC): 8 measured by ESLint's complexity rule, its tab callback 4; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 8.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function StageTop({ shown, only, open, page, ui, size, full, playing, onShow, onPage, onSize, onFull }: Bar & { open: Screen | null; page: boolean; playing: boolean; onPage: () => void; onSize: (s: Size) => void; onFull: () => void }) {
  const counts = shown ? gapsByScreen(shown) : new Map<string, number>();
  // On a phone the tabs are one row that scrolls sideways; the chosen one is always in it.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current, tab = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [open, page, playing]);
  // The way out of full screen went with it, so the focus goes to the way in.
  const fill = useRef<HTMLButtonElement>(null);
  const was = useRef(full);
  useEffect(() => {
    if (was.current && !full && document.activeElement === document.body) fill.current!.focus({ preventScroll: true });
    was.current = full;
  }, [full]);
  return (
          <div className="stage__top" inert={full}>
            {!playing && <div className="tabs" ref={tabs} onFocus={(e) => { if (e.target.matches(":focus-visible")) e.target.scrollIntoView({ block: "nearest", inline: "center" }); }}>
              <button type="button" aria-pressed={!page && !open} onClick={() => onShow(null)}>All screens</button>
              {shown && screensIn(shown, only).map((s) => {
                const n = counts.get(idOf(shown.drawn, s)) ?? 0;
                return (
                  <button type="button" key={idOf(shown.drawn, s)} aria-pressed={!page && open === s} onClick={() => onShow(idOf(shown.drawn, s))}>
                    {s.name}
                    {n > 0 && <><sup aria-hidden="true">{n}</sup><span className="sr"> {n} {n === 1 ? "gap" : "gaps"}</span></>}
                  </button>
                );
              })}
              <button type="button" aria-pressed={page} onClick={() => onPage()}>{ui.level === "design" ? "Design page" : "Wireframe page"}</button>
            </div>}
            <div className="sizes">
              <Pick legend="Screen size" name="size" values={[["desktop", "Desktop"], ["tablet", "Tablet"], ["phone", "Phone"]]} value={size} onPick={(size) => onSize(size as Size)} />
              <button ref={fill} type="button" className="btn" hidden={!open || page || playing} onClick={() => onFull()}>Full screen</button>
            </div>
          </div>
  );
}

/**
 * The state bar: one screen's states, the gap ones in red, or a line about the board; while a flow is played, its steps and what to do.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(s) per render where s = screens
 * - Cyclomatic Complexity (CC): 9 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function StateBar({ shown, only, open, ui, look, full, error, play, onShow }: Omit<Bar, "size"> & { open: Screen | null; look: Look; error: string; play: Play }) {
  const screens = screensIn(shown, only);
  const people = new Set(screens.flatMap((s) => s.actors.map((a) => a.name))).size;
  if (play.stop !== null) return <PlayBar play={play} level={ui.level} />;
  return (
          <div className="bar" inert={full}>
            {open ? (
              <>
                <span>State</span>
                {statesOf(open).map((s) => (
                  <button type="button" key={s.id} className={`state${s.gap ? " is-gap" : ""}`} aria-pressed={ui.state === s.id} onClick={() => onShow(ui.screen, s.id)}>{s.label}</button>
                ))}
              </>
            ) : (
              <span>{shown ? `${screens.length} ${screens.length === 1 ? "screen" : "screens"} for ${people} ${people === 1 ? "kind" : "kinds"} of people. Open one to see its states.${ui.level === "design" && !look.theme ? " This is frontline's plain theme." : ""}` : error ? "No screens to show." : "Reading the model."}</span>
            )}
          </div>
  );
}

/**
 * What the stage shows once a model has parsed: the engine's page or the board, in either level, faded while the text does not parse.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render, plus the board's
 * - Cyclomatic Complexity (CC): 11 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function Shown({ shown, only, open, page, ui, size, look, base, full, error, play, onShow, onPress, onLeave }: Bar & { play: Play; shown: Result; open: Screen | null; page: boolean; look: Look; base: string; error: string; onPress: (p: Part) => void; onLeave: () => void }) {
  const drawn = ui.level === "design";
  const design = useMemo(() => (drawn ? { theme: look.theme, base } : null), [drawn, look.theme, base]);
  const { stop, press } = play;
  const playing = useMemo(() => (stop === null ? null : { press }), [stop, press]);
  const here = stop === null ? undefined : play.flow!.stops[stop];
  // A flow can end without having been on any screen.
  if (stop !== null && (here ? here.id : ui.screen) === null) return <NoScreen gaps={here?.gaps ?? []} />;
  return (
    <div className={error ? "is-stale" : ""}>
        {drawn && <style>{CSS}</style>}
        {page ? (
          <WholePage shown={shown} design={drawn} theme={look.theme} />
        ) : (
          <Board key={stop} shown={shown} only={only} screen={open && ui.screen} state={ui.state} size={size} full={full} design={design} playing={playing} onOpen={(n) => onShow(n)} onPress={onPress} onLeave={onLeave} />
        )}
    </div>
  );
}
