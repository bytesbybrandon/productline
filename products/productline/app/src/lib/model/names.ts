// The chosen name on the sides that have no drawing of the model (spec 091 FR-012, FR-013): from the id of a box in eventline's
// drawing to the names it stands for and back, from the parsed model alone.
import eventline from "eventline-axi/parser";
import { linesOf, whole, type Box, type Range } from "./board-lines.ts";
import type { Drawable, Policy } from "./board-view.ts";
import { boxId, placeOf } from "./contexts-view.ts";

type Named = Parameters<typeof boxId>[0][number];
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const workersOf = (p: Policy) => [...new Set(p.rules.flatMap((r) => r.worker ?? []))];

type Put = (id: string, kind: string, label: string, lines: Range[]) => void;
const at = (x: { line: number; endLine?: number }): Range => [x.line, x.endLine ?? x.line];

/** The named policies, the workers without one, and the commands they send; gives the workers that a policy runs. */
function putPolicies(model: Drawable, put: Put): Set<string> {
  for (const p of model.policies) {
    const ids = new Map(p.rules.flatMap((r, i) => (p.name || r.worker ? [[eventline.ruleBoxId(model, p, i), p.name ?? r.worker!] as const] : [])));
    ids.forEach((name, id) => put(id, "policy", name, [at(p)]));
  }
  const run = new Set(model.policies.flatMap(workersOf));
  for (const w of model.workers) if (!run.has(w.name)) put(`pol:${w.name}`, "policy", w.name, [at(w)]);
  // Commands that a policy sends and nothing defines are drawn too.
  for (const r of model.policies.flatMap((p) => p.rules)) if (r.command && !model.commands.some((c) => c.name === r.command!.name)) put(`cmd:${r.command.name}`, "command", r.command.name, []);
  return run;
}

/**
 * The boxes that eventline would draw for the names of a model, with their lines. A box of an actor goes by a command that it sends.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (once per model read)
 * - Complexity: O(S * S) where S = statements of one kind, for the names that two contexts share
 * - Cyclomatic Complexity (CC): 8, and at most 8 in idOfName, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: every branch in test/names.test.ts; target >= 80%
 * - CRAP Score: 8.0 at full coverage; threshold <= 15
 * - Caching: by the caller, on the model
 */
export function boxesIn(model: Drawable): Box[] {
  const boxes = new Map<string, Box>();
  const put: Put = (id, kind, label, lines) => {
    const has = boxes.get(id);
    if (has) has.lines.push(...lines);
    else boxes.set(id, { id, kind, label, lines });
  };
  const all = (prefix: string, kind: string, list: Named[]) => list.forEach((x) => put(`${prefix}:${boxId(list, x)}`, kind, x.name, [at(x)]));
  model.events.forEach((_, name) => put(`evt:${name}`, "event", name, []));
  all("cmd", "command", model.commands);
  all("view", "view", model.views);
  all("bnd", "boundary", model.boundaries);
  const run = putPolicies(model, put);
  // A processor above the command that it sends is drawn once, with the lines of its policy only.
  const above = new Set([...boxes.values()].filter((b) => b.kind === "policy").map((b) => `${b.id.split("@")[0]} ${b.label}`));
  for (const c of model.commands) {
    const id = `actor:${boxId(model.commands, c)}`;
    if (c.actor && !above.has(`${id} ${c.actor}`)) put(id, "actor", c.actor, [[c.line, c.line]]);
  }
  const sends = new Set(model.commands.map((c) => c.actor));
  for (const [prefix, list] of [["service", model.services], ["actor", model.actors]] as const) {
    for (const x of list) if (!sends.has(x.name) && !run.has(x.name)) put(`${prefix}:${slug(x.name)}`, "actor", x.name, [at(x)]);
  }
  return [...boxes.values()];
}

/** Whether a box is written by its own name: one above a command is written by that command, also when it is a processor's. */
const ownId = (box: Box) => box.kind !== "actor" && !box.id.startsWith("actor:");

/** The names that a box goes by in archline: with its context where two have it, by itself, and the workers of a policy. */
export function namesOfBox(model: Drawable, box: Box): string[] {
  const own = box.id.slice(box.id.indexOf(":") + 1);
  const policies = box.id.startsWith("policy:") ? model.policies.filter((p) => p.name === box.label) : [];
  return [...new Set([...(ownId(box) ? [own] : []), box.label, ...policies.flatMap(workersOf)])];
}

/** The box of a name, also of one that archline writes with its context, such as `Sales.Order`; null for what the model does not name. */
export function idOfName(model: Drawable, boxes: Box[], name: string): string | null {
  const own = name.includes(".") && boxes.find((b) => ownId(b) && b.id.endsWith(`:${name}`))?.id;
  return own || (placeOf(model, name, "", [])?.id ?? boxes.find((b) => b.label === name)?.id ?? null);
}

/** The next name of a part that stands for several, or its first (FR-014), with the others of its kind. */
export function nextOf(boxes: Box[], ids: string[], chosen: string | null): { id: string; also: string[] } {
  const id = ids[(ids.indexOf(chosen ?? "") + 1) % ids.length];
  const kind = (of: string) => boxes.find((b) => b.id === of)?.kind;
  return { id, also: ids.filter((other) => other !== id && kind(other) === kind(id)) };
}

/** The lines of the `.arch` text that hold one of the names, comments left out (FR-015). */
export function archLines(text: string, names: string[]): number[] {
  // With its context where it is written so: the same name of another context is another one.
  const written = names.filter((name) => !names.some((other) => other.endsWith(`.${name}`)));
  const any = written.map((name) => new RegExp(whole(name)));
  return text.split("\n").flatMap((line, i) => (any.some((name) => name.test(line.replace(/\/\/.*$/, ""))) ? [i + 1] : []));
}

/** The word around a place in the `.arch` text, with its context if one is written before it. */
export const wordAt = (text: string, at: number) => /[\w.-]*$/.exec(text.slice(0, at))![0] + /^[\w.-]*/.exec(text.slice(at))![0];

/** The lines of a chosen name in the model's text. */
export const linesOfId = (boxes: Box[], id: string | null, text: string, comments: [number, number][]): Range[] => {
  const box = boxes.find((b) => b.id === id);
  return box ? linesOf(box, text, comments) : [];
};
