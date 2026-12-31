import { archReferences, importEventline, parseArch } from "@/lib/archline";
import type { Said } from "./text";

/** What archline's checks say of the architecture text beside this model; null while the model has an error, because every name would then be unknown. */
export function archSide(model: string, architecture: string): Said[] | null {
  const read = model.trim() ? importEventline(model) : null;
  if (read && !read.ok) return null;
  return parseArch(architecture, archReferences(read ? { source: read.value.source, ...(read.value.draft as Record<string, unknown>) } : null)).diagnostics.map(({ severity, message, source }) => ({ severity, message, line: source?.line }));
}
