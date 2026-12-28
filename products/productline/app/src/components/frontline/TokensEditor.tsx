import { useEffect, useMemo, useRef, useState } from "react";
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
  off: boolean;
  /** Set while the text has a problem and so is not applied. */
  unapplied: React.RefObject<boolean>;
  onChange: (text: string | null) => void;
  onClose: () => void;
}

/** One picker for each color; the text holds every other name. */
function Colors({ rows, onPick }: { rows: { name: string; value: string }[]; onPick: (name: string, hex: string) => void }) {
  return (
    <fieldset className="swatches">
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
export function TokensEditor({ tokens, off, unapplied, onChange, onClose }: Props) {
  const [text, setText] = useState(tokens ?? STARTER);
  const [first] = useState(tokens);
  const applied = useRef(tokens);
  const box = useRef<HTMLTextAreaElement>(null);
  const { read, problems } = useMemo(() => check(text), [text]);
  useEffect(() => box.current!.focus(), []);
  // The file came from elsewhere: opened, removed, or changed in another tab.
  useEffect(() => {
    if (tokens === applied.current) return;
    applied.current = tokens;
    unapplied.current = false;
    setText(tokens ?? STARTER);
  }, [tokens, unapplied]);
  const write = (to: string) => {
    setText(to);
    unapplied.current = !check(to).read;
    if (unapplied.current) return;
    applied.current = to;
    onChange(to);
  };
  const undo = () => {
    setText(first ?? STARTER);
    unapplied.current = false;
    if (applied.current !== first) {
      applied.current = first;
      onChange(first);
    }
    box.current!.focus();
  };
  const colors = read?.rows.filter((r) => r.kind === "color") ?? [];
  return (
    <section className="tokens-pane" aria-labelledby="tokens-h" inert={off}>
      <div className="tokens-pane__top">
        <h2 id="tokens-h">tokens.json</h2>
        <button type="button" className="btn" disabled={text === (first ?? STARTER)} onClick={undo}>Undo changes</button>
        <button type="button" className="btn btn--ink" onClick={onClose}>{read ? "Done" : "Close without applying"}</button>
      </div>
      <p className="note" id="tokens-note">The screens follow as you type. Changes are kept in this browser with the model.</p>
      {read && <Colors rows={colors} onPick={(name, hex) => write(withColor(text, read.set, name, hex))} />}
      <label htmlFor="tokens-text">The whole file</label>
      <textarea
        ref={box}
        id="tokens-text"
        value={text}
        onChange={(e) => write(e.target.value)}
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
