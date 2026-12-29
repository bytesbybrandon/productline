import { useEffect, useMemo, useRef, useState } from "react";
import { changeBetween } from "@/lib/frontline-fix";
import { STARTER, readTokens, setBy } from "@/lib/frontline-design";
import { withColor } from "@/lib/frontline-tokens";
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
  onChange: (text: string | null) => void;
  onClose: () => void;
}

/** One picker for each color; the text holds every other name. */
function Colors({ rows, onPick, onPicked }: { rows: { name: string; value: string }[]; onPick: (name: string, hex: string) => void; onPicked: () => void }) {
  const set = useRef<HTMLFieldSetElement>(null);
  // React's onChange is each color on the way. The browser's own change event is the one that was chosen.
  useEffect(() => {
    const at = set.current!;
    at.addEventListener("change", onPicked);
    return () => at.removeEventListener("change", onPicked);
  }, [onPicked]);
  return (
    <fieldset ref={set} className="swatches">
      <legend>Colors</legend>
      {rows.map(({ name, value }) => (
        <label key={name}>
          <input type="color" value={value} onChange={(e) => onPick(name, e.target.value)} />
          {name.replace("color.", "")}
        </label>
      ))}
    </fieldset>
  );
}

/** The editor: a change that frontline can read is applied and kept at once, and any other waits here with its problems. */
export function TokensEditor({ tokens, home = "model", off, unapplied, onChange, onClose }: Props) {
  const [text, setText] = useState(tokens ?? STARTER);
  /** The file with a color that is still being picked; it goes into the text once chosen, because the edit takes the focus. */
  const [picking, setPicking] = useState<string | null>(null);
  /** What Undo changes goes back to. */
  const [first, setFirst] = useState(tokens);
  const applied = useRef(tokens);
  const box = useRef<HTMLTextAreaElement>(null);
  const { read, problems } = useMemo(() => check(picking ?? text), [picking, text]);
  useEffect(() => box.current!.focus(), []);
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
  const apply = (to: string) => {
    const file = to === (first ?? STARTER) ? first : to;
    if (file === applied.current) return;
    applied.current = file;
    onChange(file);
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
  const picked = () => {
    if (picking === null) return;
    const had = document.activeElement as HTMLElement;
    setPicking(null);
    put(picking);
    had.focus();
  };
  const colors = read?.rows.filter((r) => r.kind === "color") ?? [];
  return (
    <section className="tokens-pane" aria-labelledby="tokens-h" inert={off}>
      <div className="tokens-pane__top">
        <h2 id="tokens-h">tokens.json</h2>
        <button type="button" className="btn" disabled={text === (first ?? STARTER)} onClick={() => put(first ?? STARTER)}>Undo changes</button>
        <button type="button" className="btn btn--ink" onClick={onClose}>{read ? "Done" : "Close without applying"}</button>
      </div>
      <p className="note" id="tokens-note">The screens follow as you type. Changes are kept in this browser with the {home}.</p>
      {read && <Colors rows={colors} onPicked={picked} onPick={(name, hex) => { const to = withColor(picking ?? text, read.set, name, hex); setPicking(to); apply(to); }} />}
      <div className="tokens-pane__file">
        <label htmlFor="tokens-text">The whole file</label>
        <a href={`${__FRONTLINE_BASE__}docs/#tokens-file`} target="_blank" rel="noopener" aria-label="What it can set, in a new tab">What it can set</a>
      </div>
      <textarea
        ref={box}
        id="tokens-text"
        value={text}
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
