import { useEffect, useRef, useState, type ReactNode } from "react";
import eventline from "eventline-axi/parser";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { reportError } from "@/lib/report-error";
import { wordOf, type Finding } from "@/lib/model/findings";
import { Apart, difference, droppedFrom, findModel, listed, putIn, roughly, type Model, type Parse, type Put, type Row, type Unread } from "./answer";
import { modelSide } from "./model-side";
import type { CopyApp, Source, Taker, Tell } from "./source";
import { fenced } from "./text";
import "./answer.css";

const parse = eventline.parse as unknown as Parse;
const STAYS = "Your model stays as it is.";
const WHOLE = "Give me the whole model back in one code block, with nothing left out.";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Result {
  kind: "result";
  base: string;
  text: string;
  rows: Row[];
  dropped: { count: number; lines: string[] };
  /** Null for the whole model. */
  put: Put | null;
  /** The checks before and after; null when they could not be run. */
  found: { fresh: Finding[]; gone: Finding[]; same: Finding[] } | null;
  others: number;
  /** The person's own model has an error, so its parts are not known. */
  unsure: boolean;
}
type Shown = { kind: "box" } | { kind: "none"; begins: string } | { kind: "unread"; at: Unread } | { kind: "apart"; why: string } | Result;

function readOwn(text: string): { model: Model | null; error?: string } {
  try {
    return { model: parse(text) };
  } catch (e) {
    return { model: null, error: (e as Error).message };
  }
}

/** The findings that are new, gone and as before; the line a finding is on, and lines that it names, may have moved. */
async function compared(before: string, after: string, profile?: string): Promise<Result["found"]> {
  const [was, is] = (await Promise.all([modelSide({ model: before, profile }), modelSide({ model: after, profile })])).map((side) => (side.found as Finding[] | null | undefined)?.filter((f) => !f.accepted));
  if (!is || (!was && before.trim())) return null;
  const key = (f: Finding) => `${f.severity} ${f.message.replace(/\b(lines?) [\d, and]+/g, "$1 ")}`;
  const left = [...(was ?? [])];
  const [fresh, same]: Finding[][] = [[], []];
  for (const f of is) {
    const at = left.findIndex((x) => key(x) === key(f));
    if (at < 0) fresh.push(f);
    else same.push(...left.splice(at, 1));
  }
  return { fresh, gone: left, same };
}

/** What a reply would do to the model, or why it cannot be taken. */
async function judge(reply: string, base: string, profile?: string): Promise<Shown> {
  const own = base.trim() ? readOwn(base) : { model: null };
  const found = findModel(reply, own.error ? roughly(base) : own.model, parse);
  if (found.kind === "none") return { kind: "none", begins: reply.trim().split("\n")[0].slice(0, 200) };
  if (!("text" in found)) return found;
  let put: Put | null = null;
  if (found.kind === "piece") {
    if (own.error) return { kind: "apart", why: `The answer is a piece, and your own model has an error, so the piece cannot be put into it: ${own.error}` };
    try {
      put = putIn(base, found.text, parse);
    } catch (e) {
      if (!(e instanceof Apart)) throw e;
      return { kind: "apart", why: `The answer is a piece, and it cannot be put into your model: ${e.message} shares a line with something else, here or in the answer.` };
    }
  }
  const text = put ? put.text : `${found.text.trimEnd()}\n`;
  const after = put ? readOwn(text) : { model: found.model };
  if (!after.model) return { kind: "apart", why: `The answer is a piece, and with it your model could not be read: ${after.error}` };
  const missing = own.error ? [...new Set(roughly(base).contexts.map((c) => c.name))].filter((name) => !after.model!.contexts.some((c) => c.name === name)) : [];
  return {
    kind: "result",
    base,
    text,
    rows: difference(base, text),
    dropped: own.model ? droppedFrom({ text: base, model: own.model }, { text, model: after.model }) : { count: missing.length, lines: missing.map((name) => `the context ${name}`) },
    put,
    found: await compared(base, text, profile),
    others: found.others,
    unsure: !!own.error,
  };
}

const saying = (f: Finding, line: boolean) => {
  const word = wordOf(f.severity);
  return `${word[0].toUpperCase()}${word.slice(1)}${line && f.line ? `, line ${f.line}` : ""}: ${f.message}`;
};
function Checks({ found, whole }: { found: Result["found"]; whole: boolean }) {
  if (!found) return <p>The checks could not be run.</p>;
  const { fresh, gone, same } = found;
  return (
    <section className="space-y-1.5">
      <h3 className="font-semibold">{whole ? "What the checks say" : "What the checks would then say about the whole model"}</h3>
      {fresh.length + gone.length + same.length === 0 ? (
        <p>No findings.</p>
      ) : (
        <dl className="answer-found">
          {[["New", fresh, true] as const, ["Gone", gone, false] as const].map(([name, list, line]) =>
            list.length ? [<dt key={name}>{name}</dt>, <dd key={`${name} `}>{list.map((f, i) => <p key={i}>{saying(f, line)}</p>)}</dd>] : null)}
          {same.length > 0 && [<dt key="s">As before</dt>, <dd key="t">{plural(same.length, "finding")}</dd>]}
        </dl>
      )}
    </section>
  );
}

function Line({ row }: { row: Row }) {
  const [look, sign, said] = row.sign === "+" ? ["add", "+", "Added: "] : row.sign === "-" ? ["del", "\u2212", "Removed: "] : ["", "", ""];
  return (
    <li className={look}>
      <span className="n">{row.line}</span>
      <span className="s" aria-hidden="true">{sign}</span>
      <code>
        {said && <span className="sr-only">{said}</span>}
        {row.words ? row.words.map(([text, changed], i) => (changed ? <mark key={i}>{text}</mark> : text)) : row.text || " "}
      </code>
    </li>
  );
}
/** The changed lines with one line around them; the rows between open on a press. */
function Difference({ rows }: { rows: Row[] }) {
  const [open, setOpen] = useState<number[]>([]);
  const near = rows.map((_, i) => rows.slice(Math.max(0, i - 1), i + 2).some((r) => r.sign !== " "));
  const parts: ReactNode[] = [];
  for (let at = 0, to = 0; at < rows.length; at = to) {
    to = at + 1;
    while (to < rows.length && near[to] === near[at]) to++;
    // One line takes no more room than the words that would hide it.
    if (near[at] || to - at < 2 || open.includes(at)) {
      parts.push(...rows.slice(at, to).map((row, i) => <Line key={at + i} row={row} />));
      continue;
    }
    const from = at;
    parts.push(
      <li key={from} className="same">
        <button type="button" onClick={() => setOpen([...open, from])}>{to - from} lines the same: show</button>
      </li>,
    );
  }
  // In groups, so that the browser can leave out those that are out of sight: a whole new model can have thousands of rows.
  const groups = Array.from({ length: Math.ceil(parts.length / 100) }, (_, i) => parts.slice(i * 100, i * 100 + 100));
  return <div role="group" aria-label="The difference" className="answer-diff">{groups.map((group, i) => <ul key={i} style={{ containIntrinsicHeight: `auto ${group.length * 1.6}em` }}>{group}</ul>)}</div>;
}

function Head({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone, and the title says what came.
  useEffect(() => ref.current?.focus(), []);
  return (
    <DialogHeader className="pr-6 text-left">
      <DialogTitle ref={ref} tabIndex={-1} className="outline-none">{title}</DialogTitle>
      <DialogDescription>{children}</DialogDescription>
    </DialogHeader>
  );
}

const nameOf = (r: Result) => {
  if (!r.put) return "The changed model";
  return r.put.replaced.length === 1 && !r.put.added.length ? `Only the context ${r.put.replaced[0]}` : "Only a piece of the model";
};
function aboutIt(r: Result): string {
  const [more, less] = ["+", "-"].map((sign) => r.rows.filter((x) => x.sign === sign).length);
  if (!more && !less) return "Nothing would change: the answer says what your model says already.";
  const count = `${more ? plural(more, "line") : "No line"} ${more > 1 ? "are" : "is"} added and ${less || "none"} removed${r.dropped.count || r.unsure ? "" : "; no command, read model or context is lost"}`;
  return `${r.put ? "The answer is not the whole model, so it is put into yours, and the rest stays as it is. " : ""}Nothing has changed yet. ${count}.`;
}
/** Where new statements went, and that nothing old is taken out for them. */
function Placed({ put }: { put: Put }) {
  const homes = [...new Set(put.added.map((a) => a.context))];
  if (!homes.length) return null;
  const names = (context: string) => listed(put.added.filter((a) => a.context === context).map((a) => a.name));
  return (
    <div className="space-y-1">
      {homes.map((context) => (
        <p key={context}>
          <strong className="font-semibold">New: {names(context)}.</strong> {context ? `It goes into the context ${context}, where its boundary is.` : "It goes to the end, because the app cannot tell where it belongs."}
        </p>
      ))}
      <p className="text-muted-foreground">If this is a new name for something you have, the old one stays too. Remove it by hand.</p>
    </div>
  );
}

function ResultBody({ r, again }: { r: Result; again: boolean }) {
  return (
    <div className="answer-body answer-wide">
      {again && <p><strong className="font-semibold">Your model changed in the meantime</strong>, so this was made again.</p>}
      {r.unsure && <p>Your own model has an error, so the app cannot name all that would be removed. Look at the removed lines.</p>}
      {r.dropped.count > 0 && (
        <section className="space-y-1.5">
          <h3 className="font-semibold">This would remove {plural(r.dropped.count, "thing")}:</h3>
          <ul className="list-disc space-y-1 pl-5">{r.dropped.lines.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
      )}
      {r.put && <Placed put={r.put} />}
      {r.others > 0 && <p className="text-muted-foreground">The answer has {plural(r.others, "other block")} too, which {r.others === 1 ? "is" : "are"} not taken.</p>}
      <Checks found={r.found} whole={!r.put} />
      <Difference rows={r.rows} />
    </div>
  );
}

function UnreadBody({ at: { run, line, message } }: { at: Unread }) {
  const lines = run.text.split("\n");
  const from = Math.max(0, (line ?? 1) - 3);
  return (
    <div className="answer-body answer-wide">
      <p>
        {line && <strong className="font-semibold">Line {line} of the model in the answer: </strong>}
        {message.replace(/ \(line \d+\)$/, "")}
      </p>
      <ul aria-label="The lines around it" className="answer-diff">
        {line && lines.slice(from, line + 1).map((text, i) => (
          <li key={i} className={from + i + 1 === line ? "bad" : ""}>
            <span className="n">{from + i + 1}</span>
            <span className="s" aria-hidden="true">{from + i + 1 === line && "●"}</span>
            <code>{text || " "}</code>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">Copy the problem and paste it into the same chat, or correct the line here yourself.</p>
    </div>
  );
}
const problemOf = ({ run, line, message }: Unread) =>
  `The model that you gave me cannot be read.\n${line ? `Line ${line}:\n\n${fenced(run.text.split("\n")[line - 1])}\n\n` : ""}${message}\n\nCorrect it, and give me back all that you gave me before, in one code block, with nothing left out.`;

/**
 * "Paste the answer" (spec 100): the box for the reply, then what it would do to the model, with "Take it" and "Leave it". It loads on the press.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(1) per render of the box; the reading of a reply is in answer.ts, and the checks run on both texts once
 * - Cyclomatic Complexity (CC): at most 12, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e paste-the-answer.spec.ts reaches each kind of answer; target >= 70%
 * - CRAP Score: 12.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function AnswerPart({ source, taker, copied, tabs, look, onClose, tell }: { source: Source; taker: Taker; copied: boolean; tabs: ReactNode; look: CopyApp["look"]; onClose: () => void; tell: Tell }) {
  const [reply, setReply] = useState("");
  const [shown, setShown] = useState<Shown>({ kind: "box" });
  const [again, setAgain] = useState(false);
  const [note, setNote] = useState(copied ? "Copied. Paste it into the AI you use, and come back here with its answer." : "Paste here what the AI you use has answered.");
  const box = useRef<HTMLTextAreaElement>(null);
  /** What to select in the box when it is there again. */
  const select = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (shown.kind !== "box") return;
    // On a phone the keyboard would cover the buttons.
    if (select.current || matchMedia("(pointer: fine)").matches) box.current?.focus();
    if (select.current) box.current?.setSelectionRange(...select.current);
    select.current = null;
  }, [shown]);

  const read = async (text: string, repeated = false) => {
    if (!text.trim()) return;
    setAgain(repeated);
    try {
      setShown(await judge(text, taker.now(), source.profile));
    } catch (error) {
      reportError(error, "the answer of an AI couldn't be read");
      back([0, text.length], `The app could not read this answer. ${STAYS}`);
    } finally {
      // Not before: the box would lay out all of a long text just before it goes away.
      setReply(text);
    }
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) return void read(text);
      setNote("There is no text to paste yet. Copy the AI's answer first.");
    } catch {
      setNote("The browser did not let the page paste, so paste it into the box yourself.");
    }
    box.current?.focus();
  };
  const back = (at: [number, number] = [0, reply.length], say?: string) => {
    select.current = at;
    if (say) setNote(say);
    setShown({ kind: "box" });
  };
  const copyBack = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      back(undefined, "Copied. Paste it into the same chat, and come back here with the new answer.");
    } catch (error) {
      reportError(error, "the request for an AI couldn't be copied");
      setReply(text);
      back([0, text.length], "The browser did not let the page copy, so copy this yourself, and paste the new answer over it.");
    }
  };
  const take = (r: Result) => {
    if (taker.now() !== r.base) return void read(reply, true);
    const taken = taker.take(r.text);
    onClose();
    if (taken) tell("The answer is in your model.", "Undo takes it back in one step.");
  };
  const button = (name: string, press: () => void, main = false) => (
    <button key={name} type="button" className={main ? look.main : look.other} onClick={press}>{name}</button>
  );
  const leave = button("Leave it", onClose);

  if (shown.kind === "box")
    return (
      <>
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Use your AI</DialogTitle>
          <DialogDescription role="status">{note} Nothing is sent anywhere.</DialogDescription>
        </DialogHeader>
        {tabs}
        <div className="answer-body">
          <textarea
            ref={box}
            value={reply}
            rows={9}
            spellCheck={false}
            aria-label="The answer"
            placeholder="Paste the AI's whole reply here. The app finds the model in it."
            onChange={(e) => setReply(e.target.value)}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text");
              if (!text) return;
              e.preventDefault();
              const { selectionStart, selectionEnd, value } = e.currentTarget;
              void read(value.slice(0, selectionStart) + text + value.slice(selectionEnd));
            }}
            className="w-full shrink-0 resize-none border border-input bg-background p-3 text-xs leading-normal"
          />
          <p className="text-xs text-muted-foreground">You see what would change before anything does.</p>
        </div>
        <div className="answer-foot">
          {button("Close", onClose)}
          {button("Paste", () => void paste(), !reply.trim())}
          {reply.trim() !== "" && button("Read the answer", () => void read(reply), true)}
        </div>
      </>
    );
  if (shown.kind === "result") {
    const same = shown.rows.every((r) => r.sign === " ");
    const only = nameOf(shown).startsWith("Only the context") ? ` into ${shown.put!.replaced[0]}` : "";
    return (
      <>
        <Head key={shown.base} title={nameOf(shown)}>{aboutIt(shown)}</Head>
        <ResultBody r={shown} again={again} />
        <div className="answer-foot">
          {leave}
          {same ? button("Paste another", () => back()) : button(`Take it${only}`, () => take(shown), true)}
        </div>
      </>
    );
  }
  if (shown.kind === "unread") {
    const { run, line } = shown.at;
    const place = (): [number, number] => {
      const lines = reply.replace(/\r\n?/g, "\n").split("\n");
      const at = run.from + (line ?? 1) - 2;
      const start = lines.slice(0, at).reduce((sum, l) => sum + l.length + 1, 0);
      return [start, start + (lines[at]?.length ?? 0)];
    };
    return (
      <>
        <Head title="The answer cannot be read">So it cannot be taken. {STAYS}</Head>
        <UnreadBody at={shown.at} />
        <div className="answer-foot">
          {leave}
          {button("Correct it here", () => back(place()))}
          {button("Copy the problem", () => void copyBack(problemOf(shown.at)), true)}
        </div>
      </>
    );
  }
  const none = shown.kind === "none";
  return (
    <>
      <Head title={none ? "No model in this answer" : "This piece cannot be put in"}>{none ? "The app found no text that it can read as a model. " : ""}{STAYS}</Head>
      <div className="answer-body">
        {none ? (
          <>
            <p>The answer begins:</p>
            <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">{shown.begins}</blockquote>
            <p className="text-muted-foreground">If the AI asks you something, answer it there first. Or ask it for the whole model and paste what comes back.</p>
          </>
        ) : (
          <>
            <p>{shown.why}</p>
            <p className="text-muted-foreground">Copy the request and paste it into the same chat. It asks for the whole model, with nothing left out.</p>
          </>
        )}
      </div>
      <div className="answer-foot">
        {leave}
        {button("Paste another", () => back())}
        {button("Copy the request", () => void copyBack(WHOLE), true)}
      </div>
    </>
  );
}
