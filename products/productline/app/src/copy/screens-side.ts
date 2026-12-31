import type { runFrontline } from "@/lib/frontline";
import { MOST } from "@/lib/frontline-view";
import type { Said } from "./text";

/** frontline's findings: what the screens leave out, and beside them what eventline's checks say; null for a model it does not draw. */
export function screensSide(run: typeof runFrontline, text: string): { model: Said[]; screens: Said[] | null } {
  if (text.length > MOST) return { model: [], screens: null };
  const r = run(text);
  if (!r.ok) return { model: [{ severity: "error", message: r.message, line: r.line }], screens: null };
  const rows = r.findings.map(({ kind, severity, message, line }) => ({ own: kind !== "finding", said: { severity, message, line } as Said }));
  const of = (own: boolean) => rows.filter((x) => x.own === own).map((x) => x.said);
  return { model: of(false), screens: of(true) };
}
