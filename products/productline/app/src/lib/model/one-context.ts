// One context on the sides that have no drawing of the model (spec 091 FR-028 to FR-031): the names and the parts that belong to it.
import type { ArchNode, View } from "@/lib/archline";
import type { Box } from "./board-lines.ts";
import type { Drawable } from "./board-view.ts";
import { contextAt, EVERYTHING, LARGE, OVERVIEW, statementNames, type Shown } from "./contexts-view.ts";

/** What a side shows until the engine can say what this model opens on. */
export const opensOn = (model: Drawable): Shown => (new Set(model.contexts.map((c) => c.name)).size > 1 && statementNames(model).length > LARGE ? OVERVIEW : EVERYTHING);

type Homes = Map<string, Set<string>>;
type Placed = { context?: string | null };
const none = "";

/**
 * The contexts of every name of a model, "" for none; also of a name that is written with its context. An event belongs where it is recorded.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (once per model read)
 * - Complexity: O(S) where S = statements
 * - Cyclomatic Complexity (CC): 6, and at most 6 in each inner function, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: every branch in test/one-context.test.ts; target >= 80%
 * - CRAP Score: 6.0 at full coverage; threshold <= 15
 * - Caching: by the caller, on the model
 */
export function homesOf(model: Drawable): Homes {
  const homes: Homes = new Map();
  const put = (name: string | null | undefined, { context }: Placed) => {
    if (!name) return;
    for (const written of context ? [name, `${context}.${name}`] : [name]) homes.set(written, (homes.get(written) ?? new Set()).add(context || none));
  };
  for (const x of [...model.commands, ...model.views, ...model.boundaries, ...model.workers]) put(x.name, x);
  for (const c of model.commands) put(c.actor, c);
  for (const c of model.contexts) put(c.name, { context: c.name });
  for (const p of model.policies) for (const name of [p.name, ...p.rules.map((r) => r.worker)]) put(name, p);
  model.events.forEach((e, name) => {
    const by = e.emittedBy?.length ? e.emittedBy : e.declared ? [e.declared] : (e.consumedBy ?? []);
    by.forEach((x) => put(name, x));
  });
  return homes;
}

/**
 * The parts that stand for a name of the context, with only its names, and the parts for no name of the model that are joined to those (FR-029).
 *
 * # Performance & Risk Budget
 * - Tier: P1 (once per view and context)
 * - Complexity: O(N + E) where N, E = names of all parts and edges
 * - Cyclomatic Complexity (CC): 6, and at most 5 in each inner function, measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: every branch in test/one-context.test.ts; target >= 80%
 * - CRAP Score: 6.0 at full coverage; threshold <= 15
 * - Caching: by the caller, on the view
 */
export function partOfView(view: View, homes: Homes, context: string): View {
  const here = (name: string) => homes.get(name)?.has(context) ?? false;
  const elsewhere = (name: string) => homes.has(name) && !here(name);
  const only = <T extends Pick<ArchNode, "sourceRefs">>(x: T): T => ({ ...x, sourceRefs: x.sourceRefs.filter((name) => !elsewhere(name)) });
  const own = new Set(view.nodes.filter((n) => n.sourceRefs.some(here)).map((n) => n.id));
  const plain = new Set(view.nodes.filter((n) => !own.has(n.id) && !n.sourceRefs.some(elsewhere)).map((n) => n.id));
  const kept = new Set(own);
  for (const { from, to } of view.edges) {
    if (own.has(from) && plain.has(to)) kept.add(to);
    if (own.has(to) && plain.has(from)) kept.add(from);
  }
  return {
    ...view,
    nodes: view.nodes.filter((n) => kept.has(n.id)).map(only),
    // A line says what goes along it, so only what is of this context; one that carries only names of others is theirs.
    edges: view.edges.flatMap((e) => {
      const says = e.label.split(", ");
      const own = says.filter((name) => !elsewhere(name));
      return kept.has(e.from) && kept.has(e.to) && own.length ? [own.length === says.length ? e : { ...e, label: own.join(", ") }] : [];
    }),
    groups: view.groups.filter((g) => !g.sourceRefs?.some(elsewhere) || g.sourceRefs.some(here)),
  };
}

/** The contexts a box belongs to: of its lines, or for an event of each statement that records or uses it. */
export function contextsOfBox(model: Drawable, box: Box): string[] {
  const event = box.kind === "event" ? model.events.get(box.label) : undefined;
  const placed = event ? [...(event.emittedBy ?? []), ...(event.declared ? [event.declared] : []), ...(event.consumedBy ?? [])].map((x) => x.context) : box.lines.map(([line]) => contextAt(model, line));
  return [...new Set(placed.flatMap((context) => context ?? []))];
}

interface Drawn { parts: { line: number }[] }
/** The screens that show something of a context, whole (FR-031), from the lines of their parts. */
export const screensOf = <T extends Drawn>(model: Drawable, drawn: T[], context: string): T[] => drawn.filter((s) => s.parts.some((p) => contextAt(model, p.line) === context));
