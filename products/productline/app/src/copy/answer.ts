// What an AI wrote, taken back into the model: the model is found in the reply, and put in place of the old one or into it (spec 100, "The answer").
import { oneContext, type Model as Cut, type Placed } from "./block.ts";

/** What the parser's model holds beyond what the copy reads of it. */
export interface Model extends Omit<Cut, "commands" | "policies" | "system"> {
  system?: { line: number; externals: { name: string }[] } | null;
  commands: (Placed & { name: string; boundary?: { name: string } | null; branches: { reject: string | null }[]; scenarios: { name: string }[] })[];
  policies: (Placed & { trigger: { event?: string | null; schedule?: string | null }; from: { name: string }[] })[];
  declarations: (Placed & { name: string })[];
  extensionBlocks: { namespace: string; line: number }[];
}
export type Parse = (text: string) => Model;

/** A row of lines of the reply that may be a model; `from` is its first line there, counted from 1. */
export interface Run {
  text: string;
  from: number;
}
/** A problem on a line of `run`, as the parser says it. */
export interface Unread {
  run: Run;
  line: number | null;
  message: string;
}

// The first line of a statement, or one that goes on with it, at the edge of the text. Prose that begins with such a word is none.
const STATEMENT =
  /^\s*(?:(?:system|context|extension|flow|scenario)\b.*\{|(?:actor|service|worker|event)\s+[\w"-]+\s*(?:[{@(]|\/\/|$)|boundary\s+[\w"-]+\s*\(|policy\s+[\w"-]+.*=|(?:view|readmodel)\s+[\w"-]+\s*\(|every\s+\d|cron\s+"|(?:on|from)\s*\[|--?\[|->|=>|[@{})\]]|[\w".-]+\s*->\s*(?:[\w".-]+\s*->\s*)?[\w".-]+\s*\(|[\w.-]+\s*\{)/;
const IDLE = /^\s*(?:\/\/.*)?$/;
const joined = (lines: string[], from: number, to: number): Run => ({ text: lines.slice(from, to).join("\n"), from: from + 1 });
/** A block of something else: the `.arch` text, or a tokens file. */
const isOther = (run: Run) => /^\s*(?:arch\s+\d|\{)/.test(run.text);
const isModel = (run: Run) => !isOther(run) && run.text.split("\n").some((line) => STATEMENT.test(line));

/** The code blocks of a reply; the last one may be cut off. */
function fencedIn(lines: string[]): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if (!open) continue;
    const closes = (line: string) => line.trim().startsWith(open[1]) && [...line.trim()].every((c) => c === open[1][0]);
    let to = i + 1;
    while (to < lines.length && !closes(lines[to])) to++;
    runs.push(joined(lines, i + 1, to));
    i = to;
  }
  return runs;
}

/** The rows of lines between prose. Inside an open bracket every line belongs to the model. */
function betweenProse(lines: string[]): Run[] {
  const runs: Run[] = [];
  let [from, depth] = [0, 0];
  const end = (at: number) => {
    if (at > from) runs.push(joined(lines, from, at));
    [from, depth] = [at + 1, 0];
  };
  lines.forEach((line, i) => {
    if (depth === 0 && !IDLE.test(line) && !STATEMENT.test(line)) return end(i);
    for (const c of line.replace(/"[^"]*"|\/\/.*$/g, "")) depth = Math.max(0, depth + ("{[(".includes(c) ? 1 : "}])".includes(c) ? -1 : 0));
  });
  end(lines.length);
  return runs;
}

type Mine = Pick<Model, "system" | "contexts"> | null;
/**
 * Whether an answer stands for the whole model. A piece never does, so what is missing in it is not taken for removed: it has the system
 * block when the person's model has one, and more than one context when that has more than one.
 */
export function isWhole(mine: Mine, answer: Model): boolean {
  if (!mine) return true;
  const contexts = (m: Pick<Model, "contexts">) => new Set(m.contexts.map((c) => c.name)).size;
  if (contexts(mine) <= 1) return !!answer.system;
  return (!mine.system || !!answer.system) && contexts(answer) > 1;
}

/** What stands in a text that the parser cannot read, as far as `isWhole` needs it. */
export function roughly(text: string): Pick<Model, "system" | "contexts"> {
  const contexts = [...text.matchAll(/^\s*context\s+([\w-]+)/gm)].map(([, name]) => ({ name, line: 0 }));
  return { system: /^\s*system\b/m.test(text) ? { line: 0, externals: [] } : null, contexts: contexts as Model["contexts"] };
}

export type Found = { kind: "none" } | { kind: "apart"; why: string } | { kind: "unread"; at: Unread } | { kind: "whole" | "piece"; text: string; model: Model; others: number };

/** What stands in more than one block, or loose in one block twice, though it can be there once: which one counts is not ours to say. */
function twiceIn(read: { run: Run; model: Model }[]): string[] {
  const seen = new Map<string, { run: Run; first: string }>();
  const twice = new Set<string>();
  for (const { run, model } of read)
    for (const x of statementsOf(model)) {
      if (x.nameless) continue;
      const [key, first] = [`${x.kind} ${x.context} ${x.name}`, run.text.split("\n")[x.from - 1].trim()];
      const had = seen.get(key);
      // Many blocks begin with the same actor or service.
      const alike = (x.kind === "actor" || x.kind === "service") && had?.first === first;
      if (had && !alike && (had.run !== run || !x.context)) twice.add(x.name || "the system block");
      seen.set(key, { run, first });
    }
  return [...twice];
}

/** All blocks as one text, unless they clash. */
function together(read: { run: Run; model: Model }[], mine: Mine, others: number, parse: Parse): Found {
  const twice = twiceIn(read);
  if (twice.length) return { kind: "apart", why: `The answer has ${listed(twice)} twice.` };
  const text = read.map((r) => r.run.text).join("\n\n");
  try {
    const model = parse(text);
    return { kind: isWhole(mine, model) ? "whole" : "piece", text, model, others };
  } catch (e) {
    return { kind: "apart", why: `The blocks of the answer cannot be read together: ${(e as Error).message}` };
  }
}

/**
 * The model in a reply: a block that is a whole model by itself, else all of its blocks together. `others` is how many blocks are left out.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(R * L + P) where R = blocks, L = the reply's lines, P = a parse of each block and of all together
 * - Cyclomatic Complexity (CC): at most 10, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: test/copy-answer.test.ts; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function findModel(reply: string, mine: Mine, parse: Parse): Found {
  const lines = reply.replace(/\r\n?/g, "\n").split("\n");
  const blocks = fencedIn(lines);
  const all = blocks.length ? blocks : betweenProse(lines);
  const runs = all.filter(isModel);
  if (!runs.length) return { kind: "none" };
  const read = runs.map((run) => {
    try {
      return { run, model: parse(run.text) };
    } catch (e) {
      const { message, line } = e as { message: string; line?: number };
      return { run, unread: { run, message, line: line ?? null } };
    }
  });
  const whole = read.filter((r) => r.model && isWhole(mine, r.model)).at(-1);
  if (whole) return { kind: "whole", text: whole.run.text, model: whole.model!, others: blocks.length && blocks.length - 1 };
  const broken = read.find((r) => r.unread);
  if (broken) return { kind: "unread", at: broken.unread! };
  return together(read as { run: Run; model: Model }[], mine, blocks.length && blocks.length - runs.length, parse);
}

type Kind = "system" | "context" | "external" | "actor" | "service" | "worker" | "extension" | "boundary" | "event" | "command" | "refusal" | "view" | "policy" | "flow" | "scenario" | "comment";
interface Item {
  kind: Kind;
  name: string;
  context: string;
  from: number;
  to: number;
  boundary?: string;
  /** A policy without a name, known only by what starts it. */
  nameless?: boolean;
}
const policyName = (p: Model["policies"][number]) => p.name || (p.trigger.event && `on ${p.trigger.event}`) || p.trigger.schedule || `from ${p.from.map((f) => f.name).join(", ")}`;

/** Each statement but the contexts, with the line it starts on. */
function statementsOf(m: Model): Omit<Item, "to">[] {
  const at = (kind: Kind, list: Placed[], name = (x: Placed) => x.name ?? "") => list.map((x) => ({ kind, name: name(x), context: x.context || "", from: x.line }));
  return [
    ...(m.system ? [{ kind: "system" as Kind, name: "", context: "", from: m.system.line }] : []),
    ...at("actor", m.actors),
    ...at("service", m.services),
    ...at("worker", m.workers),
    ...m.extensionBlocks.map((x) => ({ kind: "extension" as Kind, name: x.namespace, context: "", from: x.line })),
    ...at("boundary", m.boundaries),
    ...at("event", m.declarations),
    ...m.commands.map((c) => ({ ...at("command", [c])[0], boundary: c.boundary?.name })),
    ...at("view", m.views),
    ...m.policies.map((p) => ({ ...at("policy", [p], () => policyName(p))[0], nameless: !p.name })),
    ...at("flow", m.flows),
  ];
}

/** Two statements on one line, or a context that whole lines cannot cut out: then nothing can be put in by itself. */
export class Apart extends Error {}

/** Every statement and context of a text with its lines. The comments between two statements belong to neither. */
function itemsOf(text: string, m: Model, parse: Parse): Item[] {
  const contexts: Item[] = [...new Set(m.contexts.map((c) => c.name))].flatMap((name) => {
    const one = oneContext(text, m as unknown as Cut, name, parse as never);
    if (!one) throw new Apart(`The context ${name}`);
    return one.blocks.map(({ from, to }) => ({ kind: "context" as Kind, name, context: "", from, to }));
  });
  const lines = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).split("\n");
  const starts = [...statementsOf(m), ...contexts].sort((a, b) => a.from - b.from);
  const items = starts.filter((s) => s.kind !== "context").map((s) => {
    const next = Math.min(lines.length + 1, ...starts.filter((o) => o !== s && o.from >= s.from).map((o) => o.from), ...contexts.filter((c) => c.from <= s.from && s.from <= c.to).map((c) => c.to));
    if (next <= s.from) throw new Apart(`${s.name || "The system block"}`);
    let to = next - 1;
    while (to > s.from && IDLE.test(lines[to - 1])) to--;
    return { ...s, to };
  });
  return [...contexts, ...items];
}

const indentOf = (line: string) => /^\s*/.exec(line)![0];
/** A statement's lines, moved to stand at `indent`. */
function movedTo(indent: string, text: string): string[] {
  const lines = text.split("\n");
  const own = Math.min(...lines.filter((l) => l.trim()).map((l) => indentOf(l).length));
  return lines.map((l) => (l.trim() ? indent + l.slice(own) : ""));
}

export interface Put {
  text: string;
  /** The contexts that were replaced. */
  replaced: string[];
  /** New statements, with the context they went into; "" is the end of the text. */
  added: { name: string; context: string }[];
}

/** Where one item of a piece goes: over the lines `from` to `to`, or before `from` when `to` is the line above it. */
function placeOf(item: Item, lines: string[], items: Item[]): { from: number; to: number; context: string; fresh: boolean } {
  const known = items.filter((x) => x.kind === item.kind && x.name === item.name);
  const same = item.nameless && known.length > 1 ? [] : known;
  const homes = item.boundary ? [...new Set(items.filter((x) => x.kind === "boundary" && x.name === item.boundary).map((x) => x.context))] : [];
  const home = item.context || (homes.length === 1 ? homes[0] : "");
  const old = same.length > 1 ? same.filter((x) => x.context === home) : same;
  if (old.length === 1) return { from: old[0].from, to: old[0].to, context: old[0].context, fresh: false };
  const block = home && items.filter((x) => x.kind === "context" && x.name === home).at(-1);
  if (block) return { from: block.to, to: block.to - 1, context: home, fresh: true };
  let end = lines.length;
  while (end > 0 && !lines[end - 1].trim()) end--;
  return item.kind === "system" ? { from: 1, to: 0, context: "", fresh: true } : { from: end + 1, to: end, context: "", fresh: true };
}

type Edit = { from: number; to: number; lines: string[] };
/** The text after all edits, which name the lines as they were before any of them. */
function edited(text: string, edits: Edit[]): string {
  const lines = text.split("\n");
  for (const { from, to, lines: put } of edits.map((e, i) => ({ ...e, i })).sort((a, b) => b.from - a.from || b.i - a.i)) lines.splice(from - 1, to - from + 1, ...put);
  return lines.join("\n");
}

/** The model with the piece's contexts: each in the place of the one it has, block for block, or at the end. */
function withContexts(mine: string, blocks: Item[], cut: (x: Item) => string, parse: Parse): Put {
  const put: Put = { text: mine, replaced: [], added: [] };
  if (!blocks.length) return put;
  const had = itemsOf(mine, parse(mine), parse).filter((x) => x.kind === "context");
  const edits: Edit[] = [];
  const fresh: string[] = [];
  for (const name of new Set(blocks.map((x) => x.name))) {
    const texts = blocks.filter((x) => x.name === name).map(cut);
    const old = had.filter((x) => x.name === name);
    if (!old.length) {
      fresh.push(...texts);
      put.added.push({ name, context: "" });
      continue;
    }
    put.replaced.push(name);
    // With another number of blocks, all of them stand where the first one was.
    const over = old.length === texts.length ? texts : [texts.join("\n\n")];
    old.forEach(({ from, to }, i) => edits.push({ from, to, lines: over[i]?.split("\n") ?? [] }));
  }
  put.text = edited(mine, edits);
  if (fresh.length) put.text = `${put.text.trimEnd()}\n\n${fresh.join("\n\n")}\n`;
  return put;
}

/**
 * A piece put into the model. A context it has takes the place of that context, a statement with a known name the place of the old one.
 * A new statement goes into the context of its boundary, else to the end.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(C * P + I * J) where C = the contexts, P = a parse of the model, I, J = the statements of the piece and of the model
 * - Cyclomatic Complexity (CC): at most 11, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: test/copy-answer.test.ts; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function putIn(mine: string, piece: string, parse: Parse): Put {
  const given = itemsOf(piece, parse(piece), parse);
  const source = piece.split("\n");
  const cut = (x: Item) => source.slice(x.from - 1, x.to).join("\n");
  const over = withContexts(mine, given.filter((x) => x.kind === "context"), cut, parse);
  const items = itemsOf(over.text, parse(over.text), parse);
  const lines = over.text.split("\n");
  const statements = given.filter((x) => x.kind !== "context" && !x.context);
  const unclear = (x: Item) => x.nameless && statements.filter((o) => o.nameless && o.name === x.name).length > 1;
  // Two policies that the same thing starts are two, and either could be the one of the model.
  const loose = new Map(statements.map((x) => [unclear(x) ? x.from : `${x.kind} ${x.name}`, x]));
  const edits: Edit[] = [];
  for (const item of loose.values()) {
    const { from, to, context, fresh } = placeOf(item, lines, unclear(item) ? items.filter((x) => x.kind !== "policy") : items);
    const indent = fresh ? (context ? "  " : "") : indentOf(lines[from - 1]);
    const moved = movedTo(indent, cut(item));
    const apart = item.kind === "system" ? [...moved, ""] : ["", ...moved];
    edits.push({ from, to, lines: fresh ? apart : moved });
    if (fresh) over.added.push({ name: item.kind === "policy" ? `the policy ${item.name}` : item.name || "The system block", context });
  }
  return { ...over, text: edited(over.text, edits) };
}

/** What a text holds that can be lost, contexts first. */
function thingsIn(text: string, m: Model): { kind: Kind; name: string; context: string; of?: string }[] {
  const thing = (kind: Kind) => (x: Placed) => ({ kind, name: x.name ?? "", context: x.context || "" });
  const inside = (kind: Kind, names: (c: Model["commands"][number]) => string[]) => m.commands.flatMap((c) => [...new Set(names(c))].map((name) => ({ kind, name: `${name} of ${c.name}`, context: c.context || "", of: c.name })));
  const events = [...m.events].flatMap(([name, e]) => {
    const by = (e.declared ?? e.emittedBy?.[0]) as { context?: string | null } | undefined;
    return by ? [{ kind: "event" as Kind, name, context: by.context || "" }] : [];
  });
  return [
    ...[...new Set(m.contexts.map((c) => c.name))].map((name) => ({ kind: "context" as Kind, name, context: "" })),
    ...(m.system ? [{ kind: "system" as Kind, name: "", context: "" }] : []),
    ...(m.system?.externals ?? []).map((x) => ({ kind: "external" as Kind, name: x.name, context: "" })),
    ...m.actors.map(thing("actor")),
    ...m.services.map(thing("service")),
    ...m.workers.map(thing("worker")),
    ...m.extensionBlocks.map((x) => ({ kind: "extension" as Kind, name: x.namespace, context: "" })),
    ...m.boundaries.map(thing("boundary")),
    ...m.commands.map(thing("command")),
    ...inside("refusal", (c) => c.branches.flatMap((b) => b.reject ?? [])),
    ...events,
    ...m.views.map(thing("view")),
    ...m.policies.map((p) => ({ kind: "policy" as Kind, name: policyName(p), context: p.context || "" })),
    ...m.flows.map(thing("flow")),
    ...inside("scenario", (c) => c.scenarios.map((s) => `"${s.name}"`)),
    ...(text.match(/^\s*\/\/.*$/gm) ?? []).map((c) => ({ kind: "comment" as Kind, name: c.trim(), context: "" })),
  ];
}

const WORDS: Record<Kind, [string, string]> = {
  system: ["the system block", ""],
  context: ["the context", "the contexts"],
  external: ["the external system", "the external systems"],
  actor: ["the actor", "the actors"],
  service: ["the service", "the services"],
  worker: ["the worker", "the workers"],
  extension: ["the extension", "the extensions"],
  boundary: ["the boundary", "the boundaries"],
  event: ["the event", "the events"],
  command: ["the command", "the commands"],
  refusal: ["the refusal", "the refusals"],
  view: ["the read model", "the read models"],
  policy: ["the policy", "the policies"],
  flow: ["the flow", "the flows"],
  scenario: ["the scenario", "the scenarios"],
  comment: ["comment line", "comment lines"],
};
export const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);

/**
 * What the old model has and the new one does not, in words, contexts first; one kind and context on a line. A statement that moved to
 * another context is still there. What a command that is gone held is not named again.
 */
export function droppedFrom(before: { text: string; model: Model }, after: { text: string; model: Model }): { count: number; lines: string[] } {
  const left = thingsIn(after.text, after.model);
  const take = (test: (x: (typeof left)[number]) => boolean) => {
    const at = left.findIndex(test);
    return at >= 0 && left.splice(at, 1).length > 0;
  };
  const old = thingsIn(before.text, before.model);
  const elsewhere = old.filter((o) => !take((x) => x.kind === o.kind && x.name === o.name && x.context === o.context));
  const gone = elsewhere.filter((o) => !take((x) => x.kind === o.kind && x.name === o.name));
  const commands = new Set(gone.filter((x) => x.kind === "command").map((x) => x.name));
  const groups = new Map<string, typeof gone>();
  const shown = gone.filter((x) => !(x.of && commands.has(x.of)));
  for (const x of shown) groups.set(`${x.kind} ${x.context}`, [...(groups.get(`${x.kind} ${x.context}`) ?? []), x]);
  const lines = [...groups.values()].map((group) => {
    const [{ kind, context }] = group;
    const word = WORDS[kind][group.length > 1 ? 1 : 0];
    if (kind === "comment") return `${group.length} ${word}`;
    return `${`${word} ${listed(group.map((x) => x.name))}`.trim()}${context ? `, from the context ${context}` : ""}`;
  });
  return { count: shown.length, lines };
}

export interface Row {
  sign: " " | "+" | "-";
  text: string;
  /** Its line in the new text; null for a removed one. */
  line: number | null;
  /** The parts of a changed line, with whether each is changed. */
  words?: [text: string, changed: boolean][];
}
type Step = [sign: Row["sign"], text: string];

/** For each pair of places the length of the longest common part from there on, in rows of `y.length + 1`; null for too large a table. */
function commonParts(x: string[], y: string[]): Uint16Array | null {
  // shortcut: 25 million cells, 50 MB; past two texts of 5,000 lines that share nothing, all is shown as removed and added.
  if (x.length * y.length > 25e6) return null;
  const wide = y.length + 1;
  const common = new Uint16Array((x.length + 1) * wide);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) common[i * wide + j] = x[i] === y[j] ? common[(i + 1) * wide + j + 1] + 1 : Math.max(common[(i + 1) * wide + j], common[i * wide + j + 1]);
  return common;
}
const signed = (sign: Row["sign"], part: string[]) => part.map((t): Step => [sign, t]);
/** The steps between two texts that differ at both ends. */
function walk(x: string[], y: string[]): Step[] {
  const common = commonParts(x, y);
  if (!common) return [...signed("-", x), ...signed("+", y)];
  const wide = y.length + 1;
  const steps: Step[] = [];
  let [i, j] = [0, 0];
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      steps.push([" ", x[i++]]);
      j++;
    } else if (common[(i + 1) * wide + j] >= common[i * wide + j + 1]) steps.push(["-", x[i++]]);
    else steps.push(["+", y[j++]]);
  }
  return [...steps, ...signed("-", x.slice(i)), ...signed("+", y.slice(j))];
}
/** The steps from `a` to `b` by their longest common part. */
function stepsBetween(a: string[], b: string[]): Step[] {
  let [start, end] = [0, 0];
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return [...signed(" ", a.slice(0, start)), ...walk(a.slice(start, a.length - end), b.slice(start, b.length - end)), ...signed(" ", a.slice(a.length - end))];
}

/** The changed words of a line that stands for another one, for each of the two; none when they share less than half. */
function wordsOf(was: string, is: string): [Row["words"], Row["words"]] | null {
  const cut = (t: string) => t.match(/[\w-]+|\s+|./g) ?? [];
  const steps = stepsBetween(cut(was), cut(is));
  const length = (sign: string) => steps.filter(([s]) => s === sign).reduce((n, [, t]) => n + t.trim().length, 0);
  if (length(" ") * 2 < Math.max(length("-"), length("+"))) return null;
  const side = (sign: string) => {
    const words: [string, boolean][] = [];
    for (const [s, t] of steps) {
      if (s !== " " && s !== sign) continue;
      const last = words.at(-1);
      if (last && last[1] === (s !== " ")) last[0] += t;
      else words.push([t, s !== " "]);
    }
    return words;
  };
  return [side("-"), side("+")];
}

/**
 * The difference of two texts, line by line, with the changed words of a line that was only changed.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(N * M) where N, M = the lines between the first and the last change, at most 25 million cells
 * - Cyclomatic Complexity (CC): at most 12, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: test/copy-answer.test.ts; target >= 70%
 * - CRAP Score: 12.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function difference(before: string, after: string): Row[] {
  let line = 0;
  const rows = stepsBetween(before.trimEnd().split("\n"), after.trimEnd().split("\n")).map(([sign, text]): Row => ({ sign, text, line: sign === "-" ? null : ++line }));
  for (let i = 0; i < rows.length; i++) {
    const run = (sign: string, from: number) => { let to = from; while (rows[to]?.sign === sign) to++; return to; };
    if (rows[i].sign !== "-") continue;
    const middle = run("-", i);
    const end = run("+", middle);
    if (middle - i === end - middle) for (let k = i; k < middle; k++) {
      const words = wordsOf(rows[k].text, rows[k + middle - i].text);
      if (words) [rows[k].words, rows[k + middle - i].words] = words;
    }
    i = end - 1;
  }
  return rows;
}
