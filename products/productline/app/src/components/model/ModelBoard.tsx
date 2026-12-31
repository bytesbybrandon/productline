import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { saveFile } from "@/lib/save-file";
import { ChevronDown, Minus, MoreHorizontal, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BoardCanvas } from "@/components/model/BoardCanvas";
import { ContextBar } from "@/components/model/ContextBar";
import { ContextOverview } from "@/components/model/ContextOverview";
import type { Places } from "@/components/model/use-places";
import type { Profile } from "@/lib/model/findings";
import billing from "@/examples/frontline/billing.dsl?raw";
import start from "@/examples/start.dsl?raw";
import { later } from "@/hooks/use-later";
import { useNames } from "@/hooks/use-names";
import { useMode } from "@/hooks/use-mode";
import { useChoice, type ModelView } from "@/hooks/use-model-view";
import type { DrawingEngine } from "@/lib/eventline-app";
import type { Box } from "@/lib/model/board-lines";
import { diagramsOf, engineOptions, fileName, isEmpty, shownDiagram, type Diagram, type Drawable } from "@/lib/model/board-view";
import { limit, STEP, zoomWords, type Zoom } from "@/lib/model/board-zoom";
import { EVERYTHING, OVERVIEW, type Shown } from "@/lib/model/contexts-view";
import { loadTimeline } from "@/lib/timeline-stub";

const NO_LINKS = "Only when everything is drawn: choose Everything in the Context list first.";
const FITS = [["fit", "Fit"], ["width", "Fit width"], ["height", "Fit height"]] as const;

/** What the zoom bar and the menu do: another size, a step, or one of the fits, which a second press takes to 100%. */
const zoomOf = (v: ModelView, scale: number, onZoom: (to: Zoom) => void) => ({
  by: (step: number) => onZoom(limit(scale * step)),
  fit: (mode: Zoom) => onZoom(v.zoom === mode ? 1 : mode),
});
// A size is said once it stays: a wheel and a held key go through many.
const SETTLED_MS = 400;

/** The zoom bar. board.css puts it over the bottom of the drawing as on Architecture, but not where that is very low, or beside the line under a drawing that stands above the text. */
function ZoomBar({ v, scale, onZoom }: { v: ModelView; scale: number; onZoom: (to: Zoom) => void }) {
  const zoom = zoomOf(v, scale, onZoom);
  const by = (label: string, step: number, icon: React.ReactNode) => (
    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-xl [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11" aria-label={label} title={label} onClick={() => zoom.by(step)}>
      {icon}
    </Button>
  );
  return (
    <div className="board-tools">
      <div role="group" aria-label="Zoom" className="canvas-tools flex items-center gap-1 rounded-2xl border bg-card/95 p-1.5 shadow-lg shadow-primary/5 backdrop-blur">
        {by("Zoom out", 1 / STEP, <Minus className="h-4 w-4" />)}
        <span className="min-w-10 text-center font-mono text-xs" data-testid="zoom">
          <span className="sr-only">{zoomWords(v.zoom, scale).replace(/\d+%$/, "")}</span>
          {Math.round(scale * 100)}%
        </span>
        {by("Zoom in", STEP, <Plus className="h-4 w-4" />)}
        <div className="mx-1 h-6 w-px bg-border max-sm:hidden" aria-hidden="true" />
        {FITS.map(([mode, name]) => (
          <Button key={mode} variant={v.zoom === mode ? "default" : "ghost"} size="sm" className="h-8 rounded-xl px-2 text-xs max-sm:hidden [@media(pointer:coarse)]:h-11" aria-pressed={v.zoom === mode} onClick={() => zoom.fit(mode)}>
            {name}
          </Button>
        ))}
      </div>
    </div>
  );
}

interface OptionsProps {
  v: ModelView;
  scale: number;
  onZoom: (to: Zoom) => void;
  kind: Diagram;
  /** One context is drawn. */
  narrowed: boolean;
  svg: string;
  loose: boolean;
  onLoose: (on: boolean) => void;
  light: boolean;
  onLight: (on: boolean) => void;
}

const inView = (css: string) => !!document.querySelector(css)?.getClientRects().length;

/** What is drawn and how, which is seldom changed (spec 078 User Stories 3 and 6), and the part of the zoom bar that has no room. */
function Options({ v, scale, onZoom, kind, narrowed, svg, loose, onLoose, light, onLight }: OptionsProps) {
  const item = "rounded-lg text-xs";
  const zoom = zoomOf(v, scale, onZoom);
  const [bar, setBar] = useState({ steps: true, fits: true });
  return (
    <DropdownMenu onOpenChange={(open) => open && setBar({ steps: inView(".board-tools"), fits: inView(".board-tools [aria-pressed]") })}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="ml-auto h-8 shrink-0 rounded-xl px-2 text-xs" aria-label="Options of the drawing">
          <span className="max-sm:hidden">Options</span>
          <ChevronDown className="h-3.5 w-3.5 max-sm:hidden" />
          <MoreHorizontal className="h-4 w-4 sm:hidden" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl">
        {!bar.steps && (
          <>
            <DropdownMenuLabel inset className="py-1 font-mono text-xs">{Math.round(scale * 100)}%</DropdownMenuLabel>
            {([["Zoom out", 1 / STEP], ["Zoom in", STEP]] as const).map(([name, step]) => (
              // The menu stays, for more than one step.
              <DropdownMenuItem key={name} inset className={item} onSelect={(e) => { e.preventDefault(); zoom.by(step); }}>
                {name}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {!bar.fits && (
          <DropdownMenuRadioGroup value={String(v.zoom)} onValueChange={(mode) => zoom.fit(mode as Zoom)}>
            {FITS.map(([mode, name]) => (
              <DropdownMenuRadioItem key={mode} value={mode} className={item}>
                {name}
              </DropdownMenuRadioItem>
            ))}
            <DropdownMenuSeparator />
          </DropdownMenuRadioGroup>
        )}
        <DropdownMenuCheckboxItem className={item} checked={loose} onCheckedChange={onLoose}>
          Show loose ends
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem className={item} checked={v.links} disabled={narrowed} onCheckedChange={(on) => v.change({ links: on })}>
          <span>
            Links
            {narrowed && <span className="block">{NO_LINKS}</span>}
          </span>
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem className={item} checked={light} onCheckedChange={onLight}>
          Light drawing
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem inset className={item} onSelect={() => saveFile(fileName(kind), svg, "image/svg+xml")}>
          Download SVG
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Where an empty project starts: a few lines to go on from, or a whole example. */
function Start({ onStart }: { onStart: (text: string) => void }) {
  return (
    <div className="mb-start text-sm">
      <div className="mb-start-lines">
        <p className="text-base font-semibold">Start with one thing a person can do.</p>
        <p className="text-muted-foreground">Write who does it, what they do, and what the record says afterwards:</p>
        <pre className="font-mono text-xs" tabIndex={0} role="group" aria-label="A first model">{start.trimEnd()}</pre>
      </div>
      <div className="mb-start-go flex flex-wrap gap-2">
        <Button size="sm" className="h-8 rounded-xl text-xs" onClick={() => onStart(start)}>
          Use these lines
        </Button>
        <Button variant="outline" size="sm" className="h-8 rounded-xl text-xs" onClick={() => onStart(billing)}>
          Open the billing example
        </Button>
      </div>
    </div>
  );
}

interface NoticesProps {
  behind?: string | null;
  /** The line under the text already says aloud why. */
  known: boolean;
  drawn: boolean;
  told: string;
  /** For a screen reader alone: what everyone else sees change. */
  heard: string;
}

/** Why the drawing is behind the text, and what became of the last thing asked for. */
function Notices({ behind, known, drawn, told, heard }: NoticesProps) {
  const why = behind && (
    <p className="mb-behind text-sm" tabIndex={0}>
      {drawn ? "Behind: the drawing shows the last text that could be read. " : "Nothing is drawn yet. "}
      <span className="font-mono text-xs">{behind}</span>
    </p>
  );
  return (
    <div data-testid="board-status">
      {known && why}
      <div role="status">
        {!known && why}
        {told && <p className="mb-told text-xs">{told}</p>}
        {heard && <p className="sr-only">{heard}</p>}
      </div>
    </div>
  );
}

/** Says on the row of diagrams at which ends it goes on, so model-page.css fades those: people see that there is more. */
function markEnds(row: HTMLDivElement | null) {
  if (!row) return;
  const mark = () => {
    row.toggleAttribute("data-more-left", row.scrollLeft > 1);
    row.toggleAttribute("data-more-right", row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
  };
  const watch = new ResizeObserver(mark);
  // The tabs too: they grow when their font arrives.
  for (const el of [row, ...row.children]) watch.observe(el);
  row.addEventListener("scroll", mark, { passive: true });
  return () => {
    watch.disconnect();
    row.removeEventListener("scroll", mark);
  };
}

const useTimeline = later(loadTimeline, "the timeline couldn't be loaded");

/** In the drawing's place while the timeline's own code is on its way, which is asked for when it is first drawn. */
function Unloaded({ onLoaded }: { onLoaded: () => void }) {
  const [timeline, retry] = useTimeline();
  useEffect(() => {
    if (typeof timeline === "object") onLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline]);
  if (timeline !== "failed") return <p role="status" className="mp-note text-sm text-muted-foreground">Loading the timeline.</p>;
  return (
    <div role="alert" className="mp-note text-sm">
      <p>The timeline did not load.</p>
      <Button size="sm" className="mt-2 rounded-xl" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

/** In the drawing's place while there is none. `onLoaded` is there while the timeline's code is not. */
function Undrawn({ behind, none, onStart, onLoaded }: { behind?: string | null; none?: string; onStart?: (text: string) => void; onLoaded?: () => void }) {
  if (onLoaded) return <Unloaded onLoaded={onLoaded} />;
  if (behind) return null;
  return onStart ? <Start onStart={onStart} /> : <p className="mp-note text-sm text-muted-foreground">{none ?? "The drawing appears here."}</p>;
}

interface Asked {
  engine: DrawingEngine;
  model: Drawable | null;
  kind: Diagram;
  theme: "light" | "dark";
  loose: boolean;
  shown: Shown;
  links: boolean;
  profile: Profile;
  systemName?: string;
}

/** The engine's drawing of what is asked for: its SVG, why the engine refused, or what to say when there is none of it. */
function useRendered({ engine, model, kind, theme, loose, shown, links, profile, systemName }: Asked) {
  const [loads, setLoads] = useState(0);
  const drawing = useMemo((): { svg?: string; refused?: string; none?: string; unloaded?: boolean } => {
    if (!model || isEmpty(model) || shown === OVERVIEW) return { svg: "" };
    try {
      return { svg: engine.render(model, kind, "svg", theme, engineOptions(loose, shown, links, profile, systemName)) };
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      if (code === "NOT_LOADED") return { svg: "", unloaded: true };
      return code === "NO_FLOWS" ? { svg: "", none: message } : { refused: message };
    }
    // `loads` draws again once the timeline's code is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, model, kind, theme, loose, shown, links, profile, systemName, loads]);
  // The last drawing that worked stays when the engine refuses a model that was read.
  const [last, setLast] = useState("");
  if (drawing.svg !== undefined && drawing.svg !== last) setLast(drawing.svg);
  const svg = drawing.svg ?? last;
  return { svg, refused: drawing.refused, none: drawing.none, unloaded: drawing.unloaded, empty: !svg && !drawing.unloaded, onLoaded: () => setLoads((n) => n + 1) };
}

/** What a press or a zoom did, in words for a screen reader (#496): the last of them, once. */
function useHeard(v: ModelView, scale: number, marked: string | null, told: string) {
  const [words, setWords] = useState("");
  // What the page already says in its own line is not said over again.
  const pressed = marked === null || told ? "" : [words, marked].filter(Boolean).join(" ");
  const [zooms, setZooms] = useState(0);
  const [zoomed, setZoomed] = useState("");
  const size = useRef("");
  useLayoutEffect(() => {
    size.current = zoomWords(v.zoom, scale);
  });
  // Only for a zoom of the reader's own: Fit follows each new size of the pane without a word.
  useEffect(() => {
    if (!zooms) return;
    const timer = setTimeout(() => setZoomed(size.current), SETTLED_MS);
    return () => clearTimeout(timer);
  }, [zooms]);
  useEffect(() => setZoomed(""), [pressed, told]);
  const zoomTo = (zoom: Zoom) => {
    v.change({ zoom });
    setZooms((n) => n + 1);
  };
  return { heard: zoomed || pressed, setWords, zoomTo };
}

interface Props {
  engine: DrawingEngine;
  /** The last model of this project that was read. */
  model: Drawable | null;
  /** What a model that does not name its system is called (#476). */
  systemName?: string;
  /** The parser's first error, while the text is ahead of that model. */
  error: string | null;
  textless: boolean;
  /** The lines that a press has marked, in words; null when nothing was pressed. */
  marked: string | null;
  v: ModelView;
  places: Places;
  /** The messages of the findings on each box that has some. */
  badges: Map<string, string[]>;
  onOpen: (context: Shown) => void;
  onFind: (name: string) => void;
  onDrawn: (boxes: Box[]) => void;
  onPress: (id: string | null) => void;
  /** Puts a first text in an empty project. */
  onStart?: (text: string) => void;
}

/**
 * eventline's drawing of the model with its controls (spec 078 User Stories 1, 3, 5 and 6): which diagram and context, how large, what is drawn.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(M) per new model or choice, where M = its size: the engine's render; O(1) otherwise
 * - Cyclomatic Complexity (CC): 13 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e drawing.spec.ts, drawing-tools.spec.ts and contexts.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 13.0 at full coverage; threshold <= 25
 * - Caching: the drawing, on the model and the choices
 */
export function ModelBoard({ engine, model, systemName, error, textless, marked, v, places, badges, onOpen, onFind, onDrawn, onPress, onStart }: Props) {
  const { rows, shown } = places;
  const [loose, setLoose] = useChoice("looseEnds");
  const { mode } = useMode();
  // The drawing follows the page; "Light drawing" holds until the next switch of the mode.
  const [light, setLight] = useChoice("lightBoard");
  const [scale, setScale] = useState(1);
  const kind = shownDiagram(v.diagram, model);
  const theme = light ? (light === "on" ? "light" : "dark") : mode;
  const { svg, refused, none, unloaded, empty, onLoaded } = useRendered({ engine, model, kind, theme, loose: loose === "on", shown, links: v.links, profile: v.profile, systemName });
  const [names, askNames] = useNames(model);
  const { heard, setWords, zoomTo } = useHeard(v, scale, marked, places.told);
  // With nothing drawn there is no box to select. The canvas reports the rest.
  useEffect(() => {
    if (empty) onDrawn([]);
    // Only when the drawing goes, not while the timeline's code is on its way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty]);
  const behind = error ?? refused;
  const overview = shown === OVERVIEW;
  const drawnAt = `${kind} ${shown}`;

  return (
    // Over the overview no diagram is chosen, so each of them can be: of everything.
    <Tabs
      value={overview ? "" : kind}
      activationMode={overview ? "manual" : "automatic"} // or Tab alone would leave the overview
      onValueChange={(d) => {
        if (overview) onOpen(EVERYTHING);
        v.change({ diagram: d as Diagram, selected: null });
      }}
      className="mb"
      onFocus={askNames}
    >
      <ContextBar rows={rows} shown={shown} names={names} onOpen={onOpen} onFind={onFind} onTold={places.setTold} />
      <div className="mb-bars">
        <TabsList ref={markEnds} className="mb-tabs h-8 rounded-xl" aria-label="Diagram, all derived from the model">
          {diagramsOf(model).map((d) => (
            <TabsTrigger key={d.kind} value={d.kind} disabled={!!d.reason} title={d.reason} className="text-xs">
              {d.name}
            </TabsTrigger>
          ))}
        </TabsList>
        {!overview && svg && (
          <Options
            v={v}
            scale={scale}
            onZoom={zoomTo}
            kind={kind}
            narrowed={!!shown}
            svg={svg}
            loose={loose === "on"}
            onLoose={(on) => setLoose(on ? "on" : "off")}
            light={theme === "light"}
            onLight={(on) => setLight(on ? "on" : "off")}
          />
        )}
      </div>
      <Notices behind={behind} known={!!error && !textless} drawn={overview || !!svg} told={places.told} heard={heard} />
      {overview ? (
        <ContextOverview rows={rows} onOpen={onOpen} />
      ) : (
        <TabsContent value={kind} tabIndex={-1} className="mb-panel mt-0">
          {svg ? (
            <BoardCanvas
              key={drawnAt}
              svg={svg}
              diagram={kind}
              light={theme === "light"}
              selected={v.selected}
              zoom={v.zoom}
              onZoom={zoomTo}
              onScale={setScale}
              onDrawn={onDrawn}
              onPress={onPress}
              onWords={setWords}
              onLink={places.follow}
              badges={badges}
              bar={<ZoomBar v={v} scale={scale} onZoom={zoomTo} />}
            />
          ) : (
            <Undrawn behind={behind} none={none} onStart={onStart} onLoaded={unloaded ? onLoaded : undefined} />
          )}
        </TabsContent>
      )}
    </Tabs>
  );
}
