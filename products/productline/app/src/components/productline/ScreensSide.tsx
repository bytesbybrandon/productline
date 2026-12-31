import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { Coverage } from "@/components/frontline/Coverage";
import { LineKey, Numbered } from "@/components/frontline/Numbered";
import { PlayButton } from "@/components/frontline/Play";
import { Shown, StageTop, StateBar } from "@/components/frontline/Stage";
import { LevelPick, Refused } from "@/components/frontline/Tokens";
import { ModelPanel } from "@/components/productline/ModelPanel";
import { ScreensHead, ScreensPanes, type SideProps } from "@/components/productline/ScreensPage";
import { SidesPanel } from "@/components/productline/SidesPanel";
import { NameButtons } from "@/hooks/use-name-buttons";
import { TextFiles } from "@/components/productline/TextFiles";
import { useChosen, useShowsName } from "@/hooks/use-chosen";
import { useWhere, type Where } from "@/hooks/use-where";
import { useFixes } from "@/hooks/use-fixes";
import { useGapSaid } from "@/hooks/use-gap-said";
import { useFull } from "@/hooks/use-full";
import { useLight, type Target } from "@/hooks/use-light";
import { useLook } from "@/hooks/use-look";
import { usePlay } from "@/hooks/use-play";
import { REDRAW_MS } from "@/hooks/use-project";
import { say, useRun } from "@/hooks/use-run";
import { useSize } from "@/hooks/use-size";
import { readTokens, setBy } from "@/lib/frontline-design";
import type { Shown as Result } from "@/lib/frontline";
import { elementAt, placeOn } from "@/lib/frontline-lines";
import { MOST, idOf, openTokens, readAddress, wouldRecord, writeAddress, type Address } from "@/lib/frontline-view";
import type { Drawable } from "@/lib/model/board-view";
import { contextAt, EVERYTHING, OVERVIEW, type Shown as Place } from "@/lib/model/contexts-view";
import { screensOf } from "@/lib/model/one-context";
import { writeAddress as projectAddress } from "@/lib/model/side";
import { fileBase } from "@/lib/project";
import "@/styles/frontline-parts.css";
import { TokensEditor } from "@/components/frontline/TokensEditor";
import { useTokensEditor } from "@/hooks/use-tokens-editor";
import "@/styles/screens.css";

const OPEN = ".board .one";
const EMPTY = "This model is empty. Type or paste an eventline model in the text, and its screens are drawn here.";
const NO_ONE = "The model names nothing for people to see yet. A command with a person before it, or a read model that people read, gets a screen.";

/** Where the side is, in the address of the project; the full design comes first once the project has a tokens file. */
function usePlace({ place, setPlace }: SideProps["p"], tokens: string | null) {
  const ui = useMemo<Address>(() => {
    const said = readAddress(place);
    return { ...said, model: null, level: tokens !== null && !place.includes("level=") ? "design" : said.level };
  }, [place, tokens]);
  const now = useRef(ui);
  now.current = ui;
  const write = (to: Address) => writeAddress(to).slice(1) + (tokens !== null && to.level === "wire" ? "&level=wire" : "");
  // Two changes of one press each start from the other's.
  const go = (to: Partial<Address>) => {
    now.current = { ...now.current, ...to };
    setPlace(write(now.current));
  };
  return { ui, go, write };
}

/** What stands in place of the screens when there are none, and nothing while they are read. */
function NoScreens({ text, error, line, drawn, onLine }: { text: string; error: string; line?: number; drawn: number | null; onLine: (line: number) => void }) {
  if (text.trim() === "") return <p className="blank">{EMPTY}</p>;
  if (drawn === 0) return <p className="blank">{NO_ONE}</p>;
  if (drawn !== null || !error) return null;
  return (
    <div className="blank">
      <p>There are no screens to show. {error}</p>
      {line && <button type="button" className="btn" onClick={() => onLine(line)}>Go to line {line}</button>}
    </div>
  );
}

/** The project's tokens file (spec 086 User Story 3): the look it gives, and choosing and removing it, each one step of the project's undo. */
function useTokens(p: SideProps["p"], tokens: string | null, level: Address["level"], go: (to: Partial<Address>) => void, setSaid: (said: string) => void, edit: ReturnType<typeof useTokensEditor>) {
  const look = useLook(tokens);
  const [wrong, setWrong] = useState<{ file: string; problems: string[] } | null>(null);
  // The open project, and none once the side is gone: a file that is read slowly must not land in another one.
  const at = useRef<number | null>(null);
  useEffect(() => {
    at.current = p.serial;
    return () => { at.current = null; };
  }, [p.serial]);
  // A file that came from elsewhere, such as the header's Undo: what was said of the last one is over.
  const mine = useRef(tokens);
  useEffect(() => {
    if (mine.current === tokens) return;
    mine.current = tokens;
    setSaid("");
  }, [tokens, setSaid]);
  const set = (to: string | null, said: string) => {
    if (to !== mine.current) {
      if (!edit.sure() || !p.setTokens(to)) return;
      edit.unapplied.current = false;
    }
    mine.current = to;
    setWrong(null);
    look.setPlain(false);
    go({ level: "design" });
    setSaid(said);
  };
  const design = () => {
    look.setPlain(false);
    if (level !== "design") go({ level: "design" });
  };
  const type = (to: string | null, held?: boolean) => {
    mine.current = to;
    setWrong(null);
    setSaid("");
    p.typeTokens(to, held);
    design();
  };
  // Undo and Redo show what they changed: the file in the full design, and the model's text in the editor's place.
  useEffect(() => {
    const changed = p.takeStep();
    if (changed === "screens") design();
    else if (changed === "model" && edit.open) {
      if (document.activeElement?.closest(".tokens-pane")) document.getElementById("tokens-button")?.focus();
      edit.leave();
    }
  });
  const { waits } = p;
  useEffect(() => {
    if (!edit.open) return;
    waits.current = { sure: edit.sure, drop: () => { edit.unapplied.current = false; } };
    return () => { waits.current = null; };
  });
  const onFiles = async ([file]: File[]) => {
    const { serial } = p;
    const bytes = new Uint8Array(await file.slice(0, MOST + 1).arrayBuffer().catch(() => new ArrayBuffer(0)));
    if (at.current !== serial) return;
    const r = openTokens(bytes, readTokens);
    if ("text" in r) set(r.text, setBy(readTokens(r.text)));
    else setWrong({ file: file.name, problems: r.problems });
  };
  const onRemove = () => set(null, "Removed the tokens file. Undo at the top brings it back.");
  return { look, wrong, type, close: () => setWrong(null), menu: { tokens, look, onFiles, onRemove, onEdit: p.readOnly ? undefined : edit.show } };
}

/**
 * The project's chosen name on this side (spec 091 FR-016, FR-017): its screen when the switch opened the side, its mark on the open
 * screen, and a press on a part, which chooses the part's name.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(p) per render where p = parts of the screens
 * - Cyclomatic Complexity (CC): 8, and at most 7 in each inner function, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e one-name.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 8.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function useName({ p, v, textless }: SideProps, { editor, starts, found, shown, pending, ui, playing, show }: { /** Where the shown context starts in the text. */ starts: () => number | undefined; /** How often a name was found. */ found: number; editor: React.RefObject<EditorHandle | null>; shown: Result | null; pending: boolean; ui: Address; playing: boolean; show: (screen: string, state: string, at: Target) => void }) {
  const chosen = useChosen(p, v);
  useShowsName(chosen, editor, starts, textless);
  const line = /^(cmd|view):/.test(chosen.id ?? "") ? chosen.boxes.find((b) => b.id === chosen.id)?.lines[0]?.[0] : undefined;
  const part = shown && line ? elementAt(shown.drawn, line) : undefined;
  const brought = useRef(v.switched && chosen.id !== null);
  useEffect(() => {
    if (!brought.current || !shown || pending) return;
    brought.current = false;
    const on = part && placeOn(shown, part, ui.screen);
    if (on) show(on, on === ui.screen ? ui.state : "normal", { line: part.line });
  });
  // A name that was found opens its screen, also when it was chosen already.
  useEffect(() => { if (found) brought.current = true; }, [found]);
  // After every render, since the board may have drawn other parts.
  useLayoutEffect(() => {
    document.querySelectorAll("[data-chosen]").forEach((el) => el.removeAttribute("data-chosen"));
    if (part && !playing) document.querySelector(`${OPEN} [data-line="${part.line}"]`)?.setAttribute("data-chosen", "");
    document.querySelectorAll(`${OPEN} h3 button`).forEach((el) => el.setAttribute("aria-pressed", String(el.closest("[data-chosen]") !== null)));
  });
  const onClick = (e: React.MouseEvent) => {
    const el = e.target as Element;
    const at = el.closest<HTMLElement>(`${OPEN} [data-line]`);
    if (!at || !shown || playing || el.closest("a")) return; // a link goes to its screen
    const n = Number(at.dataset.line);
    const box = chosen.boxes.find((b) => /^(cmd|view):/.test(b.id) && b.lines.some(([from, to]) => from <= n && n <= to));
    if (box) v.change({ selected: box.id });
  };
  return { lit: chosen.lit, onClick };
}

/**
 * The screens of the shown context (spec 091 FR-031). A screen of another context that is asked for, from a line, a link or the panel, goes to
 * its context; another context that is asked for closes a screen that is not in it.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(p * S) per engine run and context where p, S = parts of the screens and statements
 * - Cyclomatic Complexity (CC): at most 5, and 12 in the effect, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e one-context.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 12.0 at full coverage; threshold <= 25
 * - Caching: the screens, on the engine's result
 */
function useOnly(where: Where, chosen: boolean, { shown, pending, ui, playing, go }: { shown: Result | null; pending: boolean; ui: Address; playing: boolean; go: (to: Partial<Address>) => void }) {
  const context = where.shown;
  const only = useMemo(() => {
    if (!shown || context === EVERYTHING) return undefined;
    const model = shown.model as Drawable;
    const screens = context === OVERVIEW ? [] : screensOf(model, shown.drawn, context);
    return { name: context ?? "", screens: new Set(screens.map((s) => idOf(shown.drawn, s))), holds: (line: number) => contextAt(model, line) === context };
  }, [shown, context]);
  // Undefined while no context was chosen yet: then a link to a screen decides.
  const last = useRef<Place | undefined>(undefined);
  const first = useRef(chosen);
  useEffect(() => {
    if (!where.ready || !shown || pending || playing) return;
    const moved = first.current || (last.current !== undefined && last.current !== context);
    first.current = false;
    last.current = context;
    const open = shown.drawn.find((s) => idOf(shown.drawn, s) === ui.screen);
    if (!only || !open || only.screens.has(ui.screen!)) return;
    if (moved) go({ screen: null, state: "normal" });
    else where.open(open.parts.map((p) => contextAt(shown.model as Drawable, p.line)).find(Boolean) ?? EVERYTHING);
  });
  return playing ? undefined : only;
}

/**
 * What the side knows and does: the run of the engine on the project's text, the open place, the corrections, Play and the light.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(s) per render where s = screens
 * - Cyclomatic Complexity (CC): 13 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e screens.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 13.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function useScreens(side: SideProps) {
  const { p, v, textless, onHide, takeTokens, full, onFull } = side;
  const text = p.record.text;
  const tokens = p.record.project?.screens?.tokens ?? null;
  const { ui, go, write } = usePlace(p, tokens);
  const [page, setPage] = useState(false);
  const [said, setSaid] = useState("");
  const edit = useTokensEditor(p.serial, { hidden: textless, hide: onHide }, false);
  const file = useTokens(p, tokens, ui.level, go, setSaid, edit);
  const { onFiles } = file.menu;
  useEffect(() => {
    takeTokens.current = p.readOnly ? null : onFiles;
    return () => { takeTokens.current = null; };
  });
  const { look } = file;
  const [target, setTarget] = useState<Target>({});
  const typed = useRef(false);
  const editor = useRef<EditorHandle>(null);
  const size = useSize(ui.size);
  const { shown, from, error, line, pending, take } = useRun(text, typed, { pause: REDRAW_MS, parse: p.parse, last: p.namesText });
  // On the drawn screens only: a model that does not name its system goes by the project's name (#476).
  const named = useMemo(() => shown && { ...shown, system: shown.system ?? p.record.name }, [shown, p.record.name]);
  const leave = useRef(() => onFull(false)).current;
  useFull(full, leave);
  // Another side, by Back or by the switch, has the header back.
  useEffect(() => leave, [leave]);

  const open = shown?.drawn.find((s) => idOf(shown.drawn, s) === ui.screen) ?? null;
  const show = (screen: string | null, state = "normal", at: Target = {}) => { setPage(false); setSaid(""); setTarget(at); go({ screen, state }); };
  const gap = useGapSaid({ shown, text, from, textless: textless || edit.open, ui, show });
  const off = pending || error !== "";
  const play = usePlay({
    shown, text, model: p.serial, drawnBy: [ui.level, look.theme, size],
    onOpen: (screen, first) => { show(screen); if (first) go({ level: "design" }); },
  });
  const chosen = useRef(v.context !== undefined).current;
  const [found, setFound] = useState(0);
  const where = useWhere(p, v, editor, () => setFound((n) => n + 1));
  // Before the name, whose own screen wins over the one that this closes.
  const only = useOnly(where, chosen, { shown, pending, ui, playing: play.stop !== null, go });
  const name = useName(side, { editor, starts: where.starts, found, shown, pending, ui, playing: play.stop !== null, show });
  const mine = useRef(text);
  const fixes = useFixes({
    text,
    shown: off || p.readOnly ? null : shown,
    editor,
    setText: (next, byHand) => {
      typed.current = byHand;
      mine.current = next;
      setSaid("");
      return byHand ? p.type(next) : p.correct(next);
    },
    onShow: show,
    take,
    parse: p.parse,
    steps: { before: p.fixed, undo: () => { if (!edit.sure()) return false; edit.unapplied.current = false; mine.current = p.fixed.at(-1)!; p.undo(); return true; } },
  });
  // A text that came from elsewhere, such as the header's Undo: what the panel said of the last correction is over.
  const { clear } = fixes;
  useEffect(() => {
    if (mine.current === text) return;
    mine.current = text;
    clear();
  }, [text, clear]);
  const light = useLight({ text, shown, from, pending, target, editor });
  const toLine = (at: number) => {
    if (!edit.sure()) return;
    edit.leave();
    onHide(false);
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>("#model-pane textarea")!.focus();
      editor.current!.reveal(at);
    });
  };
  // In the words of the line under the text; the engine's own name a file that a project does not have.
  const why = error && p.status.kind === "error" ? p.status.message.replace(/\.$/, "") : error;
  const base = projectAddress(p.record.id ?? "", "screens", write({ ...ui, screen: null, state: "normal" }));
  return { text, tokens, ui, go, look, file, edit, page, setPage, said, setSaid, editor, size, shown, named, error, why, line, leave, open, show, gap, off, play, playing: play.stop !== null, where, only, name, fixes, light, toLine, base };
}
type Screens = ReturnType<typeof useScreens>;

/** The stage: the tabs, the state bar or the flow's steps, the screens, and the line that says what a press would do. */
function Stage({ s, full, onFull }: { s: Screens; full: boolean; onFull: SideProps["onFull"] }) {
  const { shown, ui, go, show, play, playing, error, size } = s;
  const some = shown !== null && shown.drawn.length > 0;
  const only = s.only?.screens;
  const overview = !playing && s.where.overview;
  return (
    <section className="stage" id="stage" aria-label="Screens" data-stacks="899" onClick={s.name.onClick}>
      {overview || (some && (
        <>
          <StageTop shown={shown} only={only} open={s.open} page={s.page} ui={ui} size={size} full={full} playing={playing} onShow={show} onPage={() => s.setPage(true)} onSize={(size) => go({ size })} onFull={() => onFull(true)} />
          <StateBar shown={shown} only={only} open={s.page ? null : s.open} play={play} ui={ui} look={s.look} full={full} error={error} onShow={show} />
          <NameButtons value={!playing}>
            <Shown shown={s.named!} only={only} open={s.open} page={s.page} ui={ui} size={size} look={s.look} base={s.base} full={full} error={error} play={play} onShow={(to) => (playing ? s.setSaid("Exit opens the other screens.") : show(to))} onPress={(part) => { if (!play.pressed(part)) s.setSaid(wouldRecord(shown.model, part)); }} onLeave={s.leave} />
          </NameButtons>
          {only?.size === 0 && !s.page && <p className="blank">No screen shows anything of {s.only!.name}.</p>}
        </>
      ))}
      <NoScreens text={s.text} error={s.why} line={s.line} drawn={shown && shown.drawn.length} onLine={s.toLine} />
      <div className="says">
        <div className="kept" role="status">{s.file.wrong && <Refused wrong={s.file.wrong} onClose={s.file.close} />}</div>
        <p className="say" role="status">{(some || !error) && say(s.why, some, s.said)}</p>
        <p className="sr" role="status">{s.gap.words}</p>
      </div>
    </section>
  );
}

/**
 * Screens in a project (spec 086): frontline's stage, coverage panel and Play around productline's editor, on the project's one text and undo list.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from its parts
 * - Cyclomatic Complexity (CC): 11 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e screens.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ScreensSide({ held, ...props }: SideProps & { held: React.RefObject<[number, number] | null> }) {
  const { p, v, textless, full, onFull } = props;
  const s = useScreens(props);
  const { shown, play, playing, off, light, fixes } = s;
  // Who typed while this code was on its way types on.
  useLayoutEffect(() => {
    const box = held.current && document.querySelector<HTMLTextAreaElement>("#model-pane textarea");
    if (!box) return;
    box.focus();
    box.setSelectionRange(...held.current!);
    held.current = null;
  }, [held]);
  const frame = (box: React.ReactNode) => (
    <>
      <LineKey place={light.place} onShow={s.show} />
      <Numbered light={light} text={s.text} wrote={fixes.wrote}>{box}</Numbered>
    </>
  );
  return (
    <ScreensPanes
      textless={textless}
      out={playing}
      inert={full}
      className={`${full ? " is-full" : ""}${playing ? " is-playing" : ""}`}
      text={<><TextFiles p={p} v={v} /><ModelPanel p={p} editor={s.editor} lit={light.lit} soft={s.name.lit.filter((n) => !light.lit.includes(n))} onType={fixes.type} drawn frame={frame} /></>}
      instead={s.edit.open && !p.readOnly && <TokensEditor home="project" tokens={s.tokens} off={full} unapplied={s.edit.unapplied} onChange={s.file.type} onClose={() => { p.flush(); s.edit.close(); }} />}
    >
      <ScreensHead v={v} out={playing} inert={full} row={s.where.row}>
        <LevelPick level={s.ui.level} onLevel={(level) => s.go({ level })} off={p.readOnly} saveAs={`${fileBase(p.record.name)}.tokens.json`} {...s.file.menu} />
        {!playing && <PlayButton play={play} off={off} onSay={s.setSaid} />}
      </ScreensHead>
      <Stage s={s} full={full} onFull={onFull} />
      {!playing && !full && <SidesPanel p={p} v={v} stage={{ shown, show: s.show }} />}
      {shown && <div inert={full} className="cover-wrap"><Coverage shown={shown} fixes={fixes} only={s.where.shown ? s.only : undefined} off={off || p.readOnly} error={s.error !== ""} errorLine={s.line} onFind={s.gap.find} /></div>}
    </ScreensPanes>
  );
}
