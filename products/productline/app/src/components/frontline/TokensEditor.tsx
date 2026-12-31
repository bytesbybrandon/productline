import { useEffect, useMemo, useRef, useState } from "react";
import { belowScreens } from "@/hooks/use-tokens-editor";
import { changeBetween } from "@/lib/frontline-fix";
import { STARTER, readTokens, setBy } from "@/lib/frontline-design";
import { withValue } from "@/lib/frontline-tokens";
import { MOST } from "@/lib/frontline-view";

// The model's tokens file, edited in the place of the model's text while the screens beside it follow.

const check = (text: string) => {
  if (text.length > MOST) return { problems: ["The file is larger than 400 kB."] };
  const read = readTokens(text);
  return read.ok ? { read, problems: [] } : { problems: read.problems.map((p) => p.message) };
};

interface Props {
  tokens: string | null;
  /** What the file is kept with. */
  home?: "model" | "project";
  off: boolean;
  /** Set while the text has a problem and so is not applied. */
  unapplied: React.RefObject<boolean>;
  /** `held` while a slider or a color is still being moved. */
  onChange: (text: string | null, held?: boolean) => void;
  onClose: () => void;
}

/** The names with a slider: each with its label, and its least and most in rem. The text can hold a value outside them. */
const SLIDERS: [string, [name: string, label: string, min: number, max: number][]][] = [
  ["Corners", [["radius.control", "control", 0, 2], ["radius.card", "card", 0, 2]]],
  ["Spacing", [["space.unit", "unit", 0, 2]]],
  ["Text sizes", [["font.title-size", "title", 1, 4], ["font.section-size", "section", 0.75, 3], ["font.body-size", "body", 0.75, 1.5], ["font.small-size", "small", 0.75, 1.25]]],
];
const PX = 16;

type Row = { name: string; kind: string; value: string };

/** A slider in the unit that the file uses. */
function Slider({ group, label, min, max, value, onPick }: { group: string; label: string; min: number; max: number; value: string; onPick: (to: string) => void }) {
  const unit = value.endsWith("rem") ? "rem" : "px";
  const [each, step] = unit === "rem" ? [1, 0.025] : [PX, 1];
  return (
    <label>
      {label}
      <input
        type="range"
        min={min * each}
        max={max * each}
        step={step}
        value={parseFloat(value)}
        aria-label={`${group}, ${label}`}
        aria-valuetext={`${parseFloat(value)} ${unit}`}
        onChange={(e) => onPick(e.target.value + unit)}
      />
      <span aria-hidden="true">{value}</span>
    </label>
  );
}

/** A picker for each color and a slider for each size that has one; the text holds every other name. */
function Controls({ rows, onPick, onPicked }: { rows: Row[]; onPick: (name: string, to: string) => void; onPicked: (at: HTMLElement) => void }) {
  const set = useRef<HTMLDivElement>(null);
  // React's onChange is each value on the way. The browser's own change event is the one that was chosen, and a slider that is let go where it started has none.
  useEffect(() => {
    const at = set.current!;
    const picked = (e: Event) => onPicked(e.target as HTMLElement);
    at.addEventListener("change", picked);
    at.addEventListener("pointerup", picked);
    return () => {
      at.removeEventListener("change", picked);
      at.removeEventListener("pointerup", picked);
    };
  }, [onPicked]);
  return (
    <div ref={set} className="tokens-pane__controls">
      <fieldset className="swatches">
        <legend>Colors</legend>
        {rows.filter((r) => r.kind === "color").map(({ name, value }) => (
          <label key={name}>
            <input type="color" value={value} onChange={(e) => onPick(name, e.target.value)} />
            {name.replace("color.", "")}
          </label>
        ))}
      </fieldset>
      {SLIDERS.map(([group, all]) => (
        <fieldset key={group} className="sliders">
          <legend>{group}</legend>
          {all.map(([name, label, min, max]) => <Slider key={name} {...{ group, label, min, max }} value={rows.find((r) => r.name === name)!.value} onPick={(to) => onPick(name, to)} />)}
        </fieldset>
      ))}
    </div>
  );
}

/** The editor: a change that frontline can read is applied and kept at once, and any other waits here with its problems. */
export function TokensEditor({ tokens, home = "model", off, unapplied, onChange, onClose }: Props) {
  const [text, setText] = useState(tokens ?? STARTER);
  /** The file with a value that is still being picked; it goes into the text once chosen, because the edit takes the focus. */
  const [picking, setPicked] = useState<string | null>(null);
  const held = useRef<string | null>(null);
  const setPicking = (to: string | null) => {
    held.current = to;
    setPicked(to);
  };
  /** What Undo changes goes back to. */
  const [first, setFirst] = useState(tokens);
  const applied = useRef(tokens);
  const box = useRef<HTMLTextAreaElement>(null);
  const pane = useRef<HTMLElement>(null);
  const { read, problems } = useMemo(() => check(picking ?? text), [picking, text]);
  // A browser can have one undo list for the page: past the first step here, the next one is in the model, which is out of sight.
  const start = useRef({ text, first: true, edited: false });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !/^[zy]$/i.test(e.key)) return;
      const back = !e.shiftKey && e.key.toLowerCase() === "z";
      if (back ? start.current.first : !start.current.edited) e.preventDefault();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  // The file came from elsewhere: opened, removed, or changed in another tab. Text that waits here with a problem stays.
  useEffect(() => {
    if (tokens === applied.current) return;
    applied.current = tokens;
    setFirst(tokens);
    setPicking(null);
    if (unapplied.current) return;
    start.current = { text: tokens ?? STARTER, first: true, edited: false };
    setText(tokens ?? STARTER);
  }, [tokens, unapplied]);
  const apply = (to: string, isHeld?: boolean) => {
    const file = to === (first ?? STARTER) ? first : to;
    if (file === applied.current) return;
    applied.current = file;
    onChange(file, isHeld);
  };
  const write = (to: string, how: string) => {
    setText(to);
    start.current.first = how === "historyUndo" && to === start.current.text;
    start.current.edited = true;
    unapplied.current = !check(to).read;
    if (!unapplied.current) apply(to);
  };
  /** Puts a text in the box as one step of the browser's undo; write follows from its input event. */
  const put = (to: string) => {
    const { from, to: end, insert } = changeBetween(text, to);
    box.current!.focus();
    box.current!.setSelectionRange(from, end);
    document.execCommand(insert ? "insertText" : "delete", false, insert);
  };
  const picked = (at: HTMLElement) => {
    const to = held.current;
    if (to === null) return;
    setPicking(null);
    const top = pane.current!.scrollTop;
    if (to !== text) put(to);
    at.focus({ preventScroll: true });
    pane.current!.scrollTop = top;
    onChange(applied.current); // let go: an undo list can end the step
  };
  const undo = () => {
    put(first ?? STARTER);
    // On a phone the text would take the window, and what came back is above it.
    if (belowScreens(pane.current!)) document.getElementById("tokens-h")!.focus();
  };
  // While the file is typed on a phone, a press that took the focus would make the editor smaller under the finger, and miss.
  const press = (e: React.MouseEvent) => {
    const at = e.target as Element;
    if (document.activeElement === box.current && belowScreens(pane.current!) && !at.closest("textarea, .sliders")) e.preventDefault();
  };
  return (
    <section ref={pane} className="tokens-pane" aria-labelledby="tokens-h" inert={off} onMouseDown={press}>
      <div className="tokens-pane__top">
        <h2 id="tokens-h" tabIndex={-1}>tokens.json</h2>
        <button type="button" className="btn" disabled={text === (first ?? STARTER)} onClick={undo}>Undo changes</button>
        <button type="button" className="btn btn--ink" onClick={onClose}>{read ? "Done" : "Close without applying"}</button>
      </div>
      <p className="note" id="tokens-note">The screens follow each change at once. Changes are kept in this browser with the {home}.</p>
      {read && <Controls rows={read.rows} onPicked={picked} onPick={(name, value) => { const to = withValue(picking ?? text, read.set, name, value); setPicking(to); apply(to, true); }} />}
      <div className="tokens-pane__file">
        <label htmlFor="tokens-text">The whole file</label>
        <a href={`${__FRONTLINE_BASE__}docs/#tokens-file`} target="_blank" rel="noopener" aria-label="What it can set, in a new tab">What it can set</a>
      </div>
      <textarea
        ref={box}
        id="tokens-text"
        value={text}
        onFocus={() => { if (belowScreens(pane.current!)) box.current!.scrollIntoView(); }}
        onChange={(e) => write(e.target.value, (e.nativeEvent as InputEvent).inputType)}
        aria-invalid={!read}
        aria-describedby="tokens-note tokens-state"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        wrap="off"
      />
      <div id="tokens-state" className="tokens-pane__state" role="status">
        {read ? <p>{setBy(read)}</p> : (
          <>
            <p><strong>Not applied yet.</strong> The screens keep the last version that worked.</p>
            <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </>
        )}
      </div>
    </section>
  );
}
