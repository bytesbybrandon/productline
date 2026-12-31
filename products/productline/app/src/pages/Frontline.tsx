import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { PanelLeft } from "lucide-react";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { useCopyForAi } from "@/hooks/use-copy-for-ai";
import { useFixes } from "@/hooks/use-fixes";
import { useBack } from "@/hooks/use-back";
import { useGapSaid } from "@/hooks/use-gap-said";
import { useFull } from "@/hooks/use-full";
import { download, useModels } from "@/hooks/use-models";
import type { Target } from "@/hooks/use-light";
import { useLook, type Look } from "@/hooks/use-look";
import { usePlay, type Play } from "@/hooks/use-play";
import { useModelPane } from "@/hooks/use-model-pane";
import { say, useRun } from "@/hooks/use-run";
import { useSize } from "@/hooks/use-size";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { stepIn } from "@/lib/text-undo";
import { saveFile } from "@/lib/save-file";
import { MOST, idOf, readAddress, wouldRecord, writeAddress, type Address, type Level } from "@/lib/frontline-view";
import { readTokens, setBy } from "@/lib/frontline-design";
import { NEW, fileName, isTokens, type Models } from "@/lib/frontline-models";
import { MarkIcon } from "@/components/frontline/MarkIcon";
import { Coverage } from "@/components/frontline/Coverage";
import { DropFile } from "@/components/DropFile";
import { ModelNotice } from "@/components/frontline/ModelNotice";
import { ModelsMenu } from "@/components/frontline/ModelsMenu";
import { ModelPane } from "@/components/frontline/ModelPane";
import { PlayButton } from "@/components/frontline/Play";
import { Shown, StageTop, StateBar } from "@/components/frontline/Stage";
import { LevelPick, TokensNotice } from "@/components/frontline/Tokens";
import { TokensEditor } from "@/components/frontline/TokensEditor";
import { useTokensEditor } from "@/hooks/use-tokens-editor";
import billingTokens from "@/examples/frontline/billing.tokens.json?raw";
import toolLibraryTokens from "@/examples/frontline/tool-library.tokens.json?raw";
import toolLibrary from "@/examples/frontline/tool-library.dsl?raw";
import billing from "@/examples/frontline/billing.dsl?raw";
import twitterPure from "@/examples/frontline/twitter-pure.dsl?raw";
import twitterUi from "@/examples/frontline/twitter-ui.dsl?raw";

// frontline's page (spec 075): the real version of the design mock's app, on frontline's real engine.

const EXAMPLES: Record<string, string> = { billing, "twitter-pure": twitterPure, "twitter-ui": twitterUi, "tool-library": toolLibrary };
const MODELS = Object.keys(EXAMPLES);
const TOKENS: Record<string, string> = { billing: billingTokens, "tool-library": toolLibraryTokens };
/** The page's header: the way home and to the docs, the models, the model pane's switch, and the level of detail. */
function Top({ models, full, pane, level, look, play, off, onSay, onLevel, onLeave, onPick, onFiles, onDelete, onEdit, onRemove, onCopyForAi }: { onCopyForAi: () => void; onRemove: () => void; play: Play; off: boolean; onSay: (why: string) => void; models: Models; full: boolean; pane: ReturnType<typeof useModelPane>; level: Level; look: Look; onLevel: (l: Level) => void; onLeave: (e: React.MouseEvent) => void; onPick: (at: string) => void; onFiles: (files: File[]) => void; onDelete: (id: string) => void; onEdit?: () => void }) {
  const toggle = pane.hidden ? "Show model" : "Hide model";
  return (
    <>
      <a className="skip" href="#stage">Skip to the screens</a>
      <header className="top" inert={full}>
        {/* While a flow plays it is away but keeps its place, so nothing beside it moves. */}
        <button type="button" className={`btn pane-toggle${pane.hidden ? "" : " is-on"}`} style={play.stop === null ? undefined : { visibility: "hidden" }} aria-controls="model-pane" aria-label={toggle} title={toggle} onClick={() => pane.hide(!pane.hidden)}>
          <PanelLeft size={18} aria-hidden="true" />
        </button>
        <Link className="mark" to="/" onClick={onLeave}>
          <MarkIcon />
          <span className="mark__word">frontline</span>
        </Link>
        <Link className="top__docs" to="/docs/" onClick={onLeave}>Docs</Link>
        <h1 className="sr">frontline: the screens an eventline model states</h1>
        <ModelsMenu models={models} examples={MODELS} onPick={onPick} onFiles={onFiles} onDelete={onDelete} onCopyForAi={onCopyForAi} />
        <LevelPick level={level} look={look} tokens={models.view.tokens} saveAs={fileName(models.view.name, "tokens.json")} onLevel={onLevel} onFiles={onFiles} onRemove={onRemove} onEdit={onEdit} />
        {play.stop === null && <PlayButton play={play} off={off} onSay={onSay} />}
      </header>
    </>
  );
}

/** The undo of the model's text for a key pressed outside it: Chromium does it by itself, Firefox and Safari only in the text that has the focus. */
const inText = (step: "undo" | "redo") => () => {
  const [had, y] = [document.activeElement as HTMLElement | null, window.scrollY];
  const box = document.querySelector<HTMLTextAreaElement>(".tokens-pane textarea") ?? document.querySelector<HTMLTextAreaElement>("#model-pane textarea")!;
  if (!box.offsetParent) return; // the tokens file is hidden with the pane
  box.focus({ preventScroll: true });
  stepIn(box, step);
  box.blur(); // the page itself can have had the focus, and takes none
  had?.focus({ preventScroll: true });
  window.scrollTo(0, y);
};
const TEXT_UNDO = { undo: inText("undo"), redo: inText("redo") };

/**
 * The page: the models menu, the model, the screens stage and the coverage panel, with its place kept in the address.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(s) per render where s = screens
 * - Cyclomatic Complexity (CC): 15 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 15.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Frontline = () => {
  const [ui, setUi] = useState<Address>(() => readAddress(location.search));
  const models = useModels(EXAMPLES, TOKENS, ui.model);
  const { at, name, text, key, example } = models.view;
  useUndoKeys(TEXT_UNDO);
  const look = useLook(models.view.tokens);
  const [page, setPage] = useState(false);
  const [full, setFull] = useState(false);
  const [said, setSaid] = useState("");
  /** Said for ten seconds, over an error in the model too: such a model can be copied. */
  const [copied, setCopied] = useState("");
  useEffect(() => {
    const gone = setTimeout(() => setCopied(""), 10_000);
    return () => clearTimeout(gone);
  }, [copied]);
  const [target, setTarget] = useState<Target>({});
  const typed = useRef(false);
  const editor = useRef<EditorHandle>(null);
  const pane = useModelPane();
  const size = useSize(ui.size);
  const { shown, from, error, line, pending, take } = useRun(text, typed);
  // On the drawn screens only: a model that does not name its system goes by its name in the menu (#624).
  const named = useMemo(() => shown && { ...shown, system: shown.system ?? name }, [shown, name]);
  const leave = useRef(() => setFull(false)).current;
  useFull(full, leave);
  useEffect(() => history.replaceState(history.state, "", writeAddress({ ...ui, model: at })), [ui, at]);
  useEffect(() => { document.title = `${name}.dsl - frontline`; }, [name]);
  const open = shown?.drawn.find((s) => idOf(shown.drawn, s) === ui.screen) ?? null;
  const show = (screen: string | null, state = "normal", at: Target = {}) => { setPage(false); setSaid(""); setTarget(at); setUi((u) => ({ ...u, screen, state })); };
  const off = pending || error !== "";
  const play = usePlay({
    shown, text, model: key, drawnBy: [ui.level, look.theme, size],
    onOpen: (screen, first) => { show(screen); if (first) setLevel("design"); },
  });
  const playing = play.stop !== null;
  const forAi = useCopyForAi(() => ({ model: text, tokens: models.view.tokens ?? undefined, screens: true }), (title, about) => setCopied(`${title} ${about}`));
  const edit = useTokensEditor(key, pane, playing);
  const gap = useGapSaid({ shown, text, from, textless: edit.out, ui, show });
  const fixes = useFixes({
    text,
    shown: off ? null : shown,
    editor,
    setText: (next, byHand) => { typed.current = byHand; mine.current = next; setSaid(""); models.type(next); },
    onShow: show,
    take,
  });
  // Another model, or another tab's text for this one: the actions' Undo would write an older text over it.
  const mine = useRef(text);
  const { clear } = fixes;
  const seen = useRef(key);
  useEffect(() => {
    if (seen.current === key && mine.current === text) return;
    seen.current = key;
    mine.current = text;
    clear();
  }, [key, text, clear]);
  // The text on the page would be lost: it is not kept, or another tab holds another one (spec 082 FR-012).
  // A change is saved half a second later, so it is saved now to learn whether it can be.
  const sure = () => { models.flush(); return edit.sure() && (!models.atRisk() || confirm(`${name} is not kept with your last changes. Leave it anyway?`)); };
  useBack(sure, () => history.replaceState(history.state, "", writeAddress({ ...ui, model: at }) + location.hash));
  const swap = (open: () => void) => { if (!sure()) return false; const was = models.view.key; open(); if (models.view.key !== was) show(null); return true; };
  // The focus moves before the press ends (flushSync): a frame later, it would take the words of a person who already types elsewhere.
  const pick = (to: string) => { if (flushSync(() => swap(() => models.pick(to))) && to === NEW && !pane.hidden) document.querySelector<HTMLInputElement>("#model-name")!.select(); };
  const setLevel = (level: Level) => setUi((u) => ({ ...u, level }));
  const files = async (chosen: File[]) => {
    const read = await Promise.all(chosen.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.slice(0, MOST + 1).arrayBuffer().catch(() => new ArrayBuffer(0))) })));
    let took = false;
    const add = () => { took = models.add(read); };
    // The model stays open, but another tokens file takes the place of the one in the editor.
    if (read.every(isTokens)) { if (edit.sure()) add(); }
    else swap(add);
    if (!took) return;
    edit.unapplied.current = false;
    look.setPlain(false);
    setLevel("design");
    setSaid(setBy(readTokens(models.view.tokens!)));
  };
  const drop = useRef(files);
  drop.current = files;
  const onFiles = useRef((chosen: File[]) => void drop.current(chosen)).current;
  const remove = (id: string) => {
    if (id === at && !sure()) return;
    const was = key;
    flushSync(() => {
      models.remove(id);
      if (models.view.key !== was) show(null);
    });
    document.getElementById("undo-delete")?.focus();
  };
  // Undo goes away with its message, so the focus goes to the menu.
  const restore = () => { if (swap(models.restore)) document.querySelector<HTMLElement>(".models__button")!.focus(); };
  const save = () => download(fileName(name), text);
  const restyle = (tokens: string | null) => {
    models.setTokens(tokens);
    look.setPlain(false);
    setLevel("design");
  };
  // An answer to the notice takes its button away, so the focus goes to the text, or to what shows it while it is hidden (issue 427).
  const answer = (run: () => void) => {
    if (full) flushSync(leave); // the text takes no edit and no focus in full screen
    flushSync(run);
    // Playing goes on when the text stays the same, with the model and its button away.
    const shows = document.querySelector(".is-playing") ? "#stage" : edit.away ? "[aria-controls=model-pane]" : "#model-pane textarea";
    document.querySelector<HTMLElement>(shows)!.focus();
  };
  const answerTokens = (run: () => void) => {
    if (full) flushSync(leave);
    flushSync(run);
    // The tokens menu is there only in the full design, and "Edit look" always.
    (document.getElementById("tokens-button") ?? document.getElementById("edit-look"))?.focus();
  };
  // The other tab's text goes in as one edit, so the browser's undo brings this tab's back.
  const loadOther = () => {
    play.exit(); // another text ends it anyway, but only after the focus has moved
    models.loadTheirs();
    fixes.write(models.view.text);
    clear();
  };
  return (
    <>
      <Top onCopyForAi={forAi.ask} play={play} off={off} onSay={setSaid} models={models} full={full} pane={pane} level={ui.level} look={look} onLevel={setLevel} onLeave={(e) => { if (!sure()) e.preventDefault(); }} onPick={pick} onFiles={onFiles} onDelete={remove} onEdit={() => { play.exit(); edit.show(); }} onRemove={() => { if (!edit.sure()) return; edit.unapplied.current = false; models.setTokens(null); }} />
      {!full && <DropFile onFiles={onFiles}>Drop a .dsl file to open it as a new model, or a tokens .json file to draw this one in its look</DropFile>}
      <main
        className={`work${full ? " is-full" : ""}${pane.hidden ? " no-model" : ""}${playing ? " is-playing" : ""}`}
        id="content"
        style={(pane.width ? { "--model-width": `${pane.width}px` } : {}) as React.CSSProperties}
      >
        <section className="stage" id="stage" tabIndex={-1} aria-label="Screens">
          <StageTop shown={shown} open={open} page={page} ui={ui} size={size} full={full} playing={playing} onShow={show} onPage={() => setPage(true)} onSize={(size) => setUi((u) => ({ ...u, size }))} onFull={() => setFull(true)} />
          <StateBar shown={shown} open={page ? null : open} play={play} ui={ui} look={look} full={full} error={error} onShow={show} />
          {shown && <Shown shown={named!} open={open} page={page} ui={ui} size={size} look={look} base={writeAddress({ ...ui, model: at, screen: null, state: "normal" })} full={full} error={error} play={play} onShow={(s) => (playing ? setSaid("Exit opens the other screens.") : show(s))} onPress={(p) => { if (!play.pressed(p)) setSaid(wouldRecord(shown.model, p)); }} onLeave={leave} />}
          {text.trim() === "" && <p className="blank">This model is empty. Paste or type an eventline model beside this, open a .dsl file, or pick an example from the menu.</p>}
          <div className="says">
            <ModelNotice models={models} onKeep={() => answer(models.keepMine)} onLoad={() => answer(loadOther)} onSaveAsNew={() => answer(models.saveAsNew)} onDownload={save} onRestore={restore}><TokensNotice models={models} onDownload={() => saveFile(fileName(name, "tokens.json"), models.view.tokens!, "application/json")} onKeep={() => answerTokens(models.keepMyTokens)} onLoad={() => answerTokens(models.loadTheirTokens)} /></ModelNotice>
            <p className="say" data-copied={copied} role="status">{say(error, shown !== null, said, copied)}</p>
            <p className="sr" role="status">{gap.words}</p>
          </div>
        </section>
        <ModelPane name={name} example={example} id={key} onName={models.rename} onDownload={save} onCopyForAi={forAi.ask} text={text} shown={shown} from={from} pending={pending} wrote={fixes.wrote} target={target} errorLine={line} pane={{ ...pane, hidden: edit.out }} off={full} onType={fixes.type} onShow={show} handle={editor} />
        {edit.open && <TokensEditor tokens={models.view.tokens} off={full} unapplied={edit.unapplied} onChange={restyle} onClose={edit.close} />}
        {shown && <div inert={full} className="cover-wrap"><Coverage shown={shown} fixes={fixes} off={off} error={error !== ""} errorLine={line} onFind={gap.find} /></div>}
      </main>
      {forAi.dialog}
    </>
  );
};

export default Frontline;
