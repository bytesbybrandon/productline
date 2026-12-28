// What Architecture says about a name of the model, and its corrections (spec 091 FR-021 to FR-023). Plain TypeScript on what the page
// hands it, so node --test runs it on the real engine.
import type { ArchDocument, Archline, Result, View } from "../archline.ts";
import type { LostLine } from "./lost-lines.ts";

const FOR_FIVE_MINUTES = { engine: "redis", ttl: "5m" } as const;

/** What the parts that stand for a name are called, each once. */
export const partsFor = (view: View, names: string[]): string[] => [...new Set(view.nodes.filter((n) => n.sourceRefs.some((ref) => names.includes(ref))).map((n) => n.label))];

/** The first of the names that is a read model there: the exact one comes first. */
export const readModelNamed = <T extends { label: string }>(readModels: T[], names: string[]): T | undefined => names.flatMap((name) => readModels.find((r) => r.label === name) ?? [])[0];

const drawn = (view: View, label: string) => view.nodes.some((n) => n.kind === "cache" && n.sourceRefs.includes(label));

/** Cached in the drawing, or by a line that a strict load line keeps out of it. */
export const isCached = (doc: ArchDocument, view: View, { key, label }: { key: string; label: string }) => drawn(view, label) || (doc.caches[key]?.engine ?? "none") !== "none";

/** Caches a read model for five minutes, or takes its cache away; `none` is written only where the model or a load line still asks for one. */
export function toggleCache(engine: Archline, project: (doc: ArchDocument) => View, doc: ArchDocument, readModel: { key: string; label: string }): Result<ArchDocument> {
  const set = (cache: { engine: "redis" | "none" | null; ttl: string | null }) => engine.setCache(doc, { readModel: readModel.key, ...cache });
  if (!isCached(doc, project(doc), readModel)) return set(FOR_FIVE_MINUTES);
  const gone = set({ engine: null, ttl: null });
  return gone.ok && drawn(project(gone.value!), readModel.label) ? set({ engine: "none", ttl: null }) : gone;
}

/** The text without a statement. */
export const without = (text: string, { line, end }: LostLine) => text.split("\n").filter((_, i) => i + 1 < line || i + 1 > end).join("\n");
