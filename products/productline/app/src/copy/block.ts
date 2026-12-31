// One context of a model as a text of its own, and the names that tie it to the rest (spec 100 FR-011, FR-012).
import type { Drawable } from "../lib/model/board-view.ts";

type Ref = { name: string };
export type Placed = { name?: string | null; line: number; endLine?: number; context?: string | null };
/** What the engine's model holds beyond what the drawing reads of it. */
export interface Model extends Omit<Drawable, "commands" | "views" | "policies" | "flows"> {
  system?: { externals: Ref[] } | null;
  commands: (Placed & { name: string; actor: string; boundary?: Ref | null; on: Ref[]; from: Ref[] })[];
  views: (Placed & { name: string; sources: Ref[] })[];
  policies: (Placed & { trigger: { event?: string | null }; from: Ref[]; rules: { worker?: string | null; command?: Ref | null }[] })[];
  flows: (Placed & { name: string; steps: Ref[] })[];
}
export type Parse = (text: string) => Model;

/** Lines `from` to `to` of the whole text, both counted from 1. */
export interface Block {
  text: string;
  from: number;
  to: number;
}
/** A name and the context it belongs to, "" outside any. */
export interface Tie {
  name: string;
  context: string;
}
export interface OneContext {
  name: string;
  blocks: Block[];
  /** Names from outside that the context uses, and its own names that the rest uses. */
  uses: Tie[];
  used: Tie[];
}

const membersOf = (m: Model): Placed[] => [...m.commands, ...m.views, ...m.policies, ...m.boundaries, ...m.workers, ...m.services, ...m.actors, ...[...m.events.values()].flatMap((e) => (e.declared ? [e.declared as Placed] : []))];

/** The block that opens on a line: the parser does not say where it ends, so it is the shortest text that the parser reads as this one context. */
function blockAt(lines: string[], from: number, name: string, atLeast: number, parse: Parse): Block | null {
  for (let to = atLeast; to <= lines.length; to++) {
    if (!lines[to - 1].includes("}")) continue;
    const text = lines.slice(from - 1, to).join("\n");
    try {
      const { contexts, ...m } = parse(text);
      return contexts.length === 1 && membersOf({ contexts, ...m }).every((x) => x.context === name) ? { text, from, to } : null;
    } catch {
      // Not closed yet.
    }
  }
  return null;
}

type Kind = "command" | "view" | "boundary" | "policy" | "event" | "actor";
/** Each name with every context that has it, "" for the top level. */
function homesIn(m: Model): Map<string, Set<string>> {
  const homes = new Map<string, Set<string>>();
  const put = (kind: Kind, name: string | null | undefined, context?: string | null) => {
    if (name) homes.set(`${kind}:${name}`, (homes.get(`${kind}:${name}`) ?? new Set()).add(context || ""));
  };
  for (const [kind, list] of [["command", m.commands], ["view", m.views], ["boundary", m.boundaries], ["policy", m.policies]] as [Kind, Placed[]][]) for (const x of list) put(kind, x.name, x.context);
  // Who sends a command is matched without regard to case.
  for (const x of [...m.actors, ...m.services]) put("actor", x.name.toLowerCase(), x.context);
  for (const x of m.system?.externals ?? []) put("actor", x.name.toLowerCase());
  m.events.forEach((e, name) => (e.emittedBy?.length ? e.emittedBy : e.declared ? [e.declared as Placed] : []).forEach((by) => put("event", name, by.context)));
  return homes;
}

type Reference = [Kind[], string, string];
function* inCommands(m: Model): Generator<Reference> {
  for (const c of m.commands) {
    const at = c.context || "";
    yield [["actor"], c.actor, at];
    if (c.boundary) yield [["boundary"], c.boundary.name, at];
    for (const x of c.on) yield [["event"], x.name, at];
    for (const x of c.from) yield [["view"], x.name, at];
  }
}
function* inPolicies(m: Model): Generator<Reference> {
  for (const p of m.policies) {
    const at = p.context || "";
    if (p.trigger.event) yield [["event"], p.trigger.event, at];
    for (const x of p.from) yield [["view"], x.name, at];
    for (const r of p.rules) if (r.command) yield [["command"], r.command.name, at];
  }
}
/** What each statement names, with the context it stands in. */
function* references(m: Model): Generator<Reference> {
  yield* inCommands(m);
  yield* inPolicies(m);
  for (const v of m.views) for (const x of v.sources) yield [["event"], x.name, v.context || ""];
  for (const f of m.flows) for (const s of f.steps) yield [["command", "view", "policy"], s.name, ""];
}

/** The context a name means where it is written: its own, the top level, then another that has it; null when nothing has it. */
function homeOf(homes: Map<string, Set<string>>, kinds: Kind[], written: string, at: string): Tie | null {
  const dot = written.indexOf(".");
  const [asked, name] = dot > 0 ? [written.slice(0, dot), written.slice(dot + 1)] : [null, written];
  for (const kind of kinds) {
    const has = homes.get(`${kind}:${kind === "actor" ? name.toLowerCase() : name}`);
    if (!has || (asked !== null && !has.has(asked))) continue;
    return { name, context: asked ?? (has.has(at) ? at : has.has("") ? "" : [...has][0]) };
  }
  return null;
}

/** What is used across a context's edge, both ways. */
function tiesOf(model: Model, name: string): { uses: Tie[]; used: Tie[] } {
  const homes = homesIn(model);
  const uses = new Map<string, Tie>();
  const used = new Map<string, Tie>();
  // An event is one for the whole model, so one that another context records too is shared.
  for (const [key, has] of homes) if (key.startsWith("event:") && has.has(name) && has.size > 1) used.set(key.slice(6), { name: key.slice(6), context: name });
  for (const [kinds, written, at] of references(model)) {
    const home = homeOf(homes, kinds, written, at);
    if (home && at === name && home.context !== name) uses.set(`${home.context}.${home.name}`, home);
    if (home && at !== name && home.context === name) used.set(home.name, home);
  }
  return { uses: [...uses.values()], used: [...used.values()] };
}

/**
 * One context by itself: each of its blocks as written, and its ties. Null when a block cannot be cut out by whole lines, or the model has no such context.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(B * P + R) where B = lines that close something after a block opens, P = a parse of the block, R = references
 * - Cyclomatic Complexity (CC): 10 in homeOf, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: test/copy-block.test.ts; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function oneContext(text: string, model: Model, name: string, parse: Parse): OneContext | null {
  const lines = text.split("\n");
  const opens = model.contexts.map((c) => c.line);
  const members = membersOf(model).filter((x) => x.context === name);
  const blocks = model.contexts.filter((c) => c.name === name).map(({ line }) => {
    const next = Math.min(...opens.filter((l) => l > line), Infinity);
    const last = Math.max(line, ...members.filter((x) => x.line >= line && x.line < next).map((x) => x.endLine ?? x.line));
    return blockAt(lines, line, name, last, parse);
  });
  return blocks.length && blocks.every((b) => b !== null) ? { name, blocks: blocks as Block[], ...tiesOf(model, name) } : null;
}
