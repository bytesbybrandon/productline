import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { useFindings } from "@/components/model/use-findings";
import { usePlaces } from "@/components/model/use-places";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { later } from "@/hooks/use-later";
import { useChoice, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { blockSpans, loadEngine } from "@/lib/eventline-app";
import { boxAt, linesOf, linesSaid, litLines, type Box } from "@/lib/model/board-lines";
import type { Drawable } from "@/lib/model/board-view";
import { foundIn, marksOf, type Finding } from "@/lib/model/findings";
import { contextAt, EVERYTHING, lineOfContext, type Shown } from "@/lib/model/contexts-view";
import { readLinkView } from "@/lib/model/link-view";
import type { Status } from "@/lib/model/status";
import { SPLIT, splitKey, splitOf, type Range } from "@/lib/model/split";
import "./model-page.css";

// The drawing and eventline's engine, once per page and after it (spec 078 FR-003); after a failure, again when asked.
const fetchDrawing = () => Promise.all([import("@/components/model/ModelBoard"), import("@/components/model/Findings"), loadEngine()]).then(([m, f, engine]) => ({ Board: m.ModelBoard, Findings: f.Findings, engine }));
const useDrawing = later(fetchDrawing, "the drawing couldn't be loaded");
// Asked for before React draws the page, which takes a phone half a second (#571); another side has files of its own.
if (!readLinkView(window.location.hash).side) useDrawing.ahead();

/** An example never takes the place of something written, is written where it can be seen, and may be what a practice attempt is compared with. */
const canStart = (p: ProjectTab, textless: boolean) => !textless && !p.readOnly && !p.record.practice && p.record.text.trim() === "";

/**
 * The edge between the text and the drawing (spec 078 FR-031): dragged, moved by key, or put back with a double click.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(1) per event
 * - Cyclomatic Complexity (CC): 2 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e layout.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function Edge({ value, onChange, controls, range = SPLIT }: { value: number; onChange: (percent: number) => void; controls: string; range?: Range }) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the text"
      aria-controls={controls}
      aria-valuenow={value}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      aria-valuetext={`${value}% of the window`}
      tabIndex={0}
      title="Drag to resize. Double-click for the default width."
      className="mp-edge"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.focus();
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const panes = e.currentTarget.parentElement!.getBoundingClientRect();
        onChange(splitOf(((e.clientX - panes.left) / panes.width) * 100, range));
      }}
      onDoubleClick={() => onChange(range.start)}
      onKeyDown={(e) => {
        const next = splitKey(e.key, e.shiftKey, value, range);
        if (next === null) return;
        e.preventDefault();
        onChange(next);
      }}
    />
  );
}

/** Why the drawing is behind. The parser's own words stand under the text, so they are said here only while that is hidden. */
const stopped = ({ line, message }: Status, textless: boolean) => (textless || !line ? message : `Line ${line} cannot be read: see under the text.`);

/** The lines that the last press of a box, a finding's line or a name marked, in words; null once the caret or the text has moved on. */
function useMarked(lit: number[], text: string, textless: boolean, told: string) {
  const [pressedIn, setPressedIn] = useState<string | null>(null);
  const marked = pressedIn !== text ? null : textless ? "" : linesSaid(lit);
  // A message of the page is about something later, so what was pressed is not said again when that goes.
  useEffect(() => {
    if (told) setPressedIn(null);
  }, [told, pressedIn]);
  return [marked, (on: boolean) => setPressedIn(on ? text : null)] as const;
}

/**
 * The drawing keeps its height while a press lasts. A press takes the focus from the text, which draws what was typed at once,
 * and a button that then moves from under the pointer would miss the press (#623).
 * Its two limits hold it, not `height`: after a fixed height WebKit keeps the parts inside as high as they were.
 */
function useHeldHeight() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const off = new AbortController();
    const on = { capture: true, signal: off.signal };
    const hold = (height: string) => (el.style.minHeight = el.style.maxHeight = height);
    addEventListener("pointerdown", () => hold(`${el.getBoundingClientRect().height}px`), on);
    // After the click, which follows in the same task.
    for (const end of ["pointerup", "pointercancel", "contextmenu"]) addEventListener(end, () => setTimeout(() => hold("")), on);
    return () => off.abort();
  }, []);
  return ref;
}

interface Props {
  p: ProjectTab;
  v: ModelView;
  textless: boolean;
  /** What an app with more sides puts here: the project's text files, the switch and the panel of the sides (spec 099). */
  overText?: ReactNode;
  sideSwitch?: ReactNode;
  underDrawing?: ReactNode;
  /** What practice puts there. */
  overDrawing?: ReactNode;
  /** The page has its own title above this, so "Model" stands under it. */
  titled?: boolean;
}

/**
 * The Model page (spec 078 User Stories 1, 2, 4, 5 and 7): the text, the edge and the drawing, and what goes between the two.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(T) per key while a box is selected, where T = text length: its lines are followed to where they are now
 * - Cyclomatic Complexity (CC): 15 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e contexts.spec.ts, drawing.spec.ts, drawing-lines.spec.ts, findings.spec.ts and layout.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 15.0 at full coverage; threshold <= 25
 * - Caching: the selected box's lines, on the drawing and the text
 */
export function ModelPage({ p, v, textless, overText, sideSwitch, underDrawing, overDrawing, titled }: Props) {
  const Title = titled ? "h2" : "h1";
  const textId = useId();
  const editor = useRef<EditorHandle>(null);
  const pane = useHeldHeight();
  const [split, saveSplit] = useChoice("split");
  const [drawing, retry] = useDrawing();
  const text = p.record.text;
  const model = p.names as Drawable | null;
  const engine = typeof drawing === "object" ? drawing.engine : null;
  const places = usePlaces(engine, model, v);
  const { boxes, shown, pointed } = places;
  const percent = splitOf(split === null ? NaN : Number(split));

  const box = boxes.find((b) => b.id === v.selected);
  const ranges = useMemo(() => {
    if (pointed?.text === p.namesText) return [pointed.range];
    return box ? linesOf(box, p.namesText, blockSpans(p.namesText)) : [];
  }, [pointed, box, p.namesText]);
  const lit = useMemo(() => litLines(ranges, text, p.namesText), [ranges, text, p.namesText]);

  const [marked, press] = useMarked(lit, p.namesText, textless, places.told);

  // The checks' findings, while the text parses; until then only the parser's own error is marked.
  const waits = p.status.kind === "error";
  const { checked, findings } = useFindings(engine, model, v.profile, waits);
  const found = useMemo(() => marksOf(findings, text, p.namesText), [findings, text, p.namesText]);
  const badges = useMemo(() => foundIn(boxes, findings), [boxes, findings]);

  // Where the caret is, unless the text is ahead of the drawing (FR-022).
  const caretNow = () => (text === p.namesText ? (editor.current?.caret() ?? null) : null);
  const follow = () => {
    press(false);
    const caret = caretNow();
    if (caret === null) return;
    const id = boxAt(boxes, text, caret, model?.actors);
    // A statement of another context is drawn there; the drawing then finds the box at the caret itself.
    const there = shown !== EVERYTHING && model ? contextAt(model, text.slice(0, caret).split("\n").length) : undefined;
    if (there && there !== shown) places.open(there);
    else places.select(id);
  };
  const brought = useRef(v.switched && v.selected !== null);
  const [asked, setAsked] = useState(0);
  // A new drawing: a name at the caret wins while the text has the focus, else the selected box is kept, under its new name too.
  const drawn = (now: Box[]) => {
    const caret = caretNow();
    places.drawn(now, caret === null ? undefined : (boxAt(now, text, caret, model?.actors) ?? undefined));
    // The lines of a name chosen on another side come into view too (spec 091 User Story 3).
    if (brought.current && now.some((b) => b.id === v.selected)) {
      brought.current = false;
      setAsked((n) => n + 1);
    }
  };
  // The first line of a box that was just pressed, or of the selected one when the text comes back (FR-023).
  const first = lit[0];
  useEffect(() => {
    if (!textless && first) editor.current?.reveal(first);
    // Only when asked: typing moves the lines too, and must not scroll the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, textless]);

  // With no name chosen, the text opens at the context that is shown, on every side.
  useEffect(() => {
    // The drawing's code may still be on its way, so the choice itself is asked.
    const line = textless || v.selected ? undefined : lineOfContext(model, v.context ? v.context.shown : v.part, text, p.namesText);
    if (line && editor.current?.caret() === null) editor.current.reveal(line);
    // Only for a text that appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textless]);

  // A line of the text that was drawn, wherever it is now.
  const showLine = (line?: number) => {
    const now = line && litLines([[line, line]], text, p.namesText)[0];
    if (now) editor.current?.reveal(now);
  };
  const point = (f: Finding) => {
    places.point(f, p.namesText);
    press(true);
    showLine(f.line!);
    document.getElementById("model")!.scrollIntoView(); // on a phone the list is far below the text
  };
  const open = (context: Shown) => {
    places.open(context);
    press(false);
    const now = lineOfContext(model, context, text, p.namesText);
    if (now) editor.current?.reveal(now);
  };
  const find = (name: string) => {
    const { box: found, line } = places.find(name);
    press(true);
    const lines = found ?? { id: "", kind: "event", label: name, lines: line ? [[line, line]] : [] };
    showLine(linesOf(lines as Box, p.namesText, blockSpans(p.namesText))[0]?.[0]);
  };

  const start = (first: string) => editor.current!.apply({ from: 0, to: text.length, insert: first, selStart: first.length, selEnd: first.length });

  return (
    <div className="model-page" data-text={textless ? "hidden" : "shown"} style={{ "--mp-text": `${percent}%` } as React.CSSProperties}>
      <section id="model" aria-label="The model's text" className="mp-text" hidden={textless}>
        <div id={textId} className="mp-fill">
          {overText}
          <ModelPanel p={p} editor={editor} lit={lit} litName={box?.label.replace(/\(.*/, "")} onCaret={follow} drawn={!!engine} found={found}>
            {typeof drawing === "object" && (
              <drawing.Findings engine={drawing.engine} findings={checked} waits={waits} profile={v.profile} onProfile={v.setProfile} onPoint={point} />
            )}
          </ModelPanel>
        </div>
      </section>
      {!textless && <Edge value={percent} onChange={(n) => saveSplit(String(n))} controls="model" />}
      <section ref={pane} aria-labelledby={`${textId}-title`} className="mp-drawing">
        {overDrawing}
        <div className={sideSwitch ? "mp-head" : "sr-only"}>
          <Title id={`${textId}-title`} className="text-sm font-semibold">
            Model
          </Title>
          <p className="mp-asks text-xs text-muted-foreground">What does it do?</p>
          <div className="mp-does">
            {sideSwitch}
          </div>
        </div>
        {drawing === "waiting" && (
          <p role="status" data-coming={!!text} className="mp-note text-sm text-muted-foreground">
            Loading the drawing.
          </p>
        )}
        {drawing === "failed" && (
          <div role="alert" className="mp-note text-sm" data-testid="drawing-failed">
            <p>The drawing did not load. The text works without it.</p>
            <Button size="sm" className="mt-2 rounded-xl" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
        {typeof drawing === "object" && (
          <drawing.Board
            engine={drawing.engine}
            model={model}
            systemName={p.record.name}
            error={waits ? stopped(p.status, textless) : null}
            textless={textless}
            marked={marked}
            v={v}
            places={places}
            badges={badges}
            onOpen={open}
            onFind={find}
            onDrawn={drawn}
            onStart={canStart(p, textless) ? start : undefined}
            onPress={(id) => {
              places.select(id);
              press(true);
              setAsked((n) => n + 1);
            }}
          />
        )}
        {underDrawing}
      </section>
    </div>
  );
}
