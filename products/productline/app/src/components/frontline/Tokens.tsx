import { useRef } from "react";
import { flushSync } from "react-dom";
import type { Look } from "@/hooks/use-look";
import { useMenu } from "@/hooks/use-menu";
import { STARTER, many, setBy, type Tokens as Read } from "@/lib/frontline-design";
import type { Models } from "@/lib/frontline-models";
import type { Level } from "@/lib/frontline-view";
import { saveFile } from "@/lib/save-file";
import { Pick } from "@/components/frontline/Pick";

// The look of the full design (spec 083): the mock's switch and Identity in the top bar, and the model's tokens file.
// productline's Screens side shows the same for a project (spec 086 FR-007).

export interface TokensProps {
  tokens: string | null;
  /** The name of the downloaded file. */
  saveAs: string;
  look: Look;
  /** A project that can only be read: its file can be downloaded, and not changed. */
  off?: boolean;
  onFiles: (files: File[]) => void;
  onRemove: () => void;
  /** Opens the file in the page's own editor, where there is one. */
  onEdit?: () => void;
}

/**
 * What a tokens file sets: how many of the names, those frontline does not know, that fonts are not loaded, and each colour the contrast rule
 * changed (FR-009).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(t) per render where t = the file's unknown names
 * - Cyclomatic Complexity (CC): 6 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function Sets({ read }: { read: Read }) {
  if (!read.ok) return <p>This version of frontline can't use the model's tokens.json, so the design has the plain theme: {read.problems[0].message}</p>;
  const set = read.rows.filter((r) => r.from === "file");
  const { count, names } = read.unused;
  return (
    <>
      <p>{setBy(read)}</p>
      <ul>
        {read.contrast.filter((c) => c.changed).map((c) => <li key={c.text + c.on}>{c.text} on {c.on} has a contrast of {c.contrast} to 1, under the 4.5 that text needs, so it is drawn in {c.drawn}.</li>)}
        {count > 0 && <li>frontline has no use for {many(count, "token")} in the file{names.length > 0 && `, among them ${names.slice(0, 10).join(", ")}${names.length > 10 ? " and more" : ""}`}.</li>}
        {set.some((r) => r.kind === "fontFamily") && <li>A font shows only where it is installed.</li>}
        <li>Set by the file: {set.map((r) => r.name).join(", ")}. The other names keep the plain theme's values.</li>
      </ul>
    </>
  );
}

/**
 * The model's tokens file: what it sets, and the ways to open, download and remove one (FR-007 to FR-010).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render, plus what the file sets while open
 * - Cyclomatic Complexity (CC): 10 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function TokensMenu({ tokens, saveAs, look, off = false, onFiles, onRemove, onEdit }: TokensProps) {
  const { on, setOn, root, button, close } = useMenu();
  const file = useRef<HTMLInputElement>(null);
  const remove = () => {
    flushSync(() => { setOn(false); onRemove(); });
    (document.getElementById("undo-tokens") ?? button.current!).focus();
  };
  return (
    <div className="models" ref={root}>
      <button type="button" ref={button} className="btn" id="tokens-button" aria-expanded={on} aria-controls="tokens-menu" aria-label="Tokens file" onClick={() => setOn(!on)}>Tokens <span aria-hidden="true">&nbsp;▾</span></button>
      <input
        ref={file}
        type="file"
        accept=".json"
        hidden
        onChange={(e) => {
          const files = [...e.target.files!];
          e.target.value = ""; // so the same file can be opened again
          onFiles(files);
        }}
      />
      {on && (
        <div className="menu" id="tokens-menu" role="group" aria-labelledby="tokens-title">
          <h2 id="tokens-title">Tokens file</h2>
          <div className="menu__acts">
            {onEdit && <button type="button" className="btn btn--ink" onClick={() => { close(); onEdit(); }}>{tokens === null ? "Write one here" : "Edit here"}</button>}
            <button type="button" className={onEdit ? "btn" : "btn btn--ink"} disabled={off} onClick={() => { close(); file.current!.click(); }}>{tokens === null ? "Open a tokens file" : "Open another"}</button>
            {tokens === null
              ? <button type="button" className="btn" onClick={() => saveFile("tokens.json", STARTER, "application/json")}>Download a starter</button>
              : <button type="button" className="btn" onClick={() => saveFile(saveAs, tokens, "application/json")}>Download</button>}
            {tokens !== null && <button type="button" className="btn" disabled={off} onClick={remove}>Remove</button>}
          </div>
          {look.read ? <Sets read={look.read} /> : <p>This is frontline's plain theme. Open a tokens .json file, or drop one anywhere on the page, to see the design in your own colors and shapes.</p>}
        </div>
      )}
    </div>
  );
}

/** The top bar's switch between the wireframe and the full design, the way to change the look from both, and in the design whose look it has. */
export function LevelPick({ level, onLevel, ...file }: TokensProps & { level: Level; onLevel: (l: Level) => void }) {
  const { look } = file;
  return (
    <>
      <Pick legend="Level of detail" name="level" values={[["wire", "Wireframe"], ["design", "Full design"]]} value={level} onPick={(l) => onLevel(l as Level)} />
      {file.onEdit && <button type="button" className="btn" id="edit-look" onClick={() => { onLevel("design"); file.onEdit!(); }}>Edit look</button>}
      {level === "design" && (
        <>
        <label className="identity">
          Identity
          <select value={look.theme ? "tokens" : "plain"} onChange={(e) => look.setPlain(e.target.value === "plain")}>
            {look.read?.ok && <option value="tokens">tokens.json</option>}
            <option value="plain">Plain default</option>
          </select>
        </label>
        <TokensMenu {...file} />
        </>
      )}
    </>
  );
}

/** A tokens file that was not opened, with each problem in it. */
export const Refused = ({ wrong, onClose }: { wrong: { file: string; problems: string[] }; onClose: () => void }) => (
  <>
    <p>{wrong.file} was not opened, and nothing has changed. <button type="button" className="btn" onClick={onClose}>Close</button></p>
    <ul tabIndex={0} aria-label={`What is wrong in ${wrong.file}`}>{wrong.problems.map((p) => <li key={p}>{p}</li>)}</ul>
  </>
);

/** What the notice says of a tokens file: refused with each problem, changed by another tab too, not kept by the browser, or removed with Undo (FR-008, FR-010). */
export function TokensNotice({ models, onDownload, onKeep, onLoad }: { models: Models; onDownload: () => void; onKeep: () => void; onLoad: () => void }) {
  const { wrong, tokens, tokensKept, tokensClash, tokensGone } = models.view;
  const undo = () => {
    flushSync(models.undoTokens);
    document.getElementById("tokens-button")?.focus();
  };
  return (
    <>
      {wrong && <Refused wrong={wrong} onClose={models.closeWrong} />}
      {tokensClash && (
        <p>
          Another tab changed this model's tokens file too. Nothing is lost until you choose.
          <button type="button" className="btn" aria-label="Keep mine: tokens file" onClick={onKeep}>Keep mine</button>
          <button type="button" className="btn" aria-label="Load the other: tokens file" onClick={onLoad}>Load the other</button>
          {tokens !== null && <button type="button" className="btn" onClick={onDownload}>Download the tokens file</button>}
        </p>
      )}
      {!tokensKept && <p>This browser could not keep the tokens file, so it is gone when the page closes. <button type="button" className="btn" onClick={onDownload}>Download the tokens file</button></p>}
      {tokensGone && <p>Removed tokens.json. <button type="button" className="btn" id="undo-tokens" onClick={undo}>Undo</button></p>}
    </>
  );
}
