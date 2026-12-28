// What the frontline page works out from the engine's data, as the mock's render.js and app.js do from its hand-written models
// (spec 075, data-model.md). Pure and type-strippable, so test/frontline.test.js runs it in node.
import type { CoverageItem, Part, Screen } from "./frontline.ts";

// The devices a screen is judged on, in CSS pixels, and how wide its thumbnail is (the mock's SIZES).
export const SIZES = {
  desktop: { w: 1280, h: 800, thumb: 432 },
  tablet: { w: 820, h: 1180, thumb: 272 },
  phone: { w: 390, h: 844, thumb: 208 },
} as const;
export type Size = keyof typeof SIZES;

// Measured in Chromium: at 385 kB a key takes 0.3 s and at 988 kB 2 to 4 s, so the limit is under eventline's own 1 MB (spec 082 FR-004).
export const MOST = 400_000;

/** A tokens file's text as it is on the disk, or what is wrong with it (spec 083 FR-008). `read` is the engine's readTokens. */
export function openTokens(bytes: Uint8Array, read: (text: string) => { ok: boolean; problems: { message: string }[] }): { text: string } | { problems: string[] } {
  if (bytes.length > MOST) return { problems: ["The file is larger than 400 kB."] };
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return { problems: ["The file is not text."] }; }
  const r = read(text);
  return r.ok ? { text } : { problems: r.problems.map((p) => p.message) };
}

/** What stands beside one open screen: the guides and the border. */
export const BESIDE = 42;

/** The size to open at in a stage this wide: the largest that is not drawn far below half its size, else the phone's (spec 083 FR-017). */
export const startSize = (room: number): Size => (Object.keys(SIZES) as Size[]).find((s) => (room - BESIDE) / SIZES[s].w >= 0.45) ?? "phone";

export interface State { id: string; label: string; gap: boolean }

/**
 * The states a screen can be in, each from a line of the model: Normal, Catching up for an async read model, Empty for a list,
 * and one per refusal code. A state is a gap when the model has no text for it.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view helper)
 * - Complexity: O(p + r) where p, r = parts and refusals on the screen
 * - Cyclomatic Complexity (CC): 10 measured by ESLint's complexity rule; target <= 15
 * - Branch Coverage: 100% from test/frontline.test.js; target >= 70%
 * - CRAP Score: 10.0; threshold <= 25
 * - Caching: none
 */
export function statesOf(screen: Screen): State[] {
  const out: State[] = [{ id: "normal", label: "Normal", gap: false }];
  for (const p of screen.parts) {
    if (p.kind === "view" && p.async) out.push({ id: `lag:${p.name}`, label: "Catching up", gap: false });
    if (p.kind === "view" && (p.returns === "list" || p.returns === "page")) out.push({ id: `empty:${p.name}`, label: `Empty ${p.name}`, gap: p.empty === null });
  }
  for (const p of screen.parts) {
    if (p.kind === "command") for (const r of p.refusals) out.push({ id: `reject:${r.code}`, label: r.code, gap: r.message === null });
  }
  // Two triggers can put one element on the screen twice, and two commands can share a code: one state, a gap when any of them is.
  return [...new Map(out.map((s) => [s.id, { ...s, gap: out.some((o) => o.id === s.id && o.gap) }])).values()];
}

/** A screen's name in the address and the tabs. A suggestion can have the name of a stated screen, so it says that it is one. */
export const idOf = (all: Screen[], s: Screen): string => (s.stated || !all.some((o) => o.stated && o.name === s.name) ? s.name : `${s.name} (suggested)`);

/** The codes a part still has a message for and the model no longer has (spec 081 FR-024). */
export const leftoversOf = (coverage: CoverageItem[], p: Part): string[] =>
  coverage.filter((i) => i.id === "stale-front-fact").flatMap((i) => i.entries).filter((e) => p.line <= e.line! && e.line! <= p.endLine).map((e) => e.code!);

interface Emits { event: string }
interface Command { line: number; branches: { emits: Emits[] }[]; always: { emits: Emits[] } | null }
const eventsOf = (edge: { emits: Emits[] }) => edge.emits.map((e) => e.event).join(" and ");

/** What pressing a command's button would record: the events of each outcome that is not a refusal, and those that come with every one. */
export function wouldRecord(model: unknown, p: Part): string {
  const { branches, always } = (model as { commands: Command[] }).commands.find((c) => c.line === p.line)!;
  const outcomes = [...new Set(branches.map(eventsOf).filter(Boolean))].join(", or ");
  return `${p.name} would record ${outcomes || "nothing"}${always ? `, and always ${eventsOf(always)}` : ""}.`;
}

/** The input a type gets: the mock's checkbox, date and decimal keys, for the names LANGUAGE.md uses too. */
export function inputFor(type: string | null): { type: string; inputMode?: "decimal" } {
  if (type === "boolean" || type === "yesno") return { type: "checkbox" };
  if (type === "date") return { type: "date" };
  if (type === "datetime") return { type: "datetime-local" };
  return type === "number" ? { type: "text", inputMode: "decimal" } : { type: "text" };
}

export type Level = "wire" | "design";
export interface Address { model: string | null; level: Level; screen: string | null; state: string; /** null: neither picked nor named, so useSize chooses. */ size: Size | null }

/** The page's place, read from the address; anything unknown falls back to no size named and no screen open. Which model it names is for createModels to find. */
export function readAddress(search: string): Address {
  const q = new URLSearchParams(search);
  const size = q.get("size") ?? "";
  return {
    model: q.get("model"),
    level: q.get("level") === "design" ? "design" : "wire",
    screen: q.get("screen"),
    state: q.get("state") ?? "normal",
    size: Object.keys(SIZES).includes(size) ? (size as Size) : null,
  };
}

/** The address for a place, leaving out what is the default, as the mock does. A picked size is always named, so that it wins on any window. */
export function writeAddress(a: Address): string {
  const q = new URLSearchParams(a.model === null ? {} : { model: a.model });
  if (a.level === "design") q.set("level", a.level);
  if (a.size) q.set("size", a.size);
  if (a.screen) q.set("screen", a.screen);
  if (a.state !== "normal") q.set("state", a.state);
  return `?${q}`;
}

/** The part to mark while a flow is played (spec 085), if its stop has one; null when none is played. */
export type Playing = { press: Part | null } | null;
/** The same command on the same line: the page draws from copies of the engine's parts. */
export const isPart = (a: Part | null, b: Part): boolean => a?.line === b.line && a.name === b.name;
