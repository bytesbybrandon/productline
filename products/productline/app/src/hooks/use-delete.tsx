import { useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { ConfirmDialog, type ConfirmRequest } from "@/components/archline/ConfirmDialog";
import type { ProjectRow, ProjectTab } from "@/hooks/use-project";
import { THING } from "@/lib/words";

export const UNDO_MS = 10_000;
/** Names what goes too and is not on screen here. */
const also = (parts: string[]) => (parts.length ? ` Its ${parts.join(" and ")} ${parts.length > 1 ? "are" : "is"} deleted too.` : "");
/** Says why a menu action did not happen. */
export const failed = (what: string, reason: string | null) => reason && toast.error(`${what}: ${reason}.`, { duration: UNDO_MS });

/** Deletes a saved project: asks first, then offers Undo for 10 seconds (spec 074 FR-016). */
export function useDelete(p: ProjectTab): { ask: (row: ProjectRow) => void; dialog: ReactNode } {
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const remove = (row: ProjectRow) => {
    if (row.open && !p.sure()) return;
    // Deleting the open project can change the side, and each side has its own messages: the new one is there before the message is.
    const r = flushSync(() => p.remove(row.id));
    if ("error" in r) return failed(`${row.name} was not deleted`, r.error);
    toast(`${row.name} deleted.`, {
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => failed(`${row.name} was not restored`, r.restore()) },
    });
  };
  const ask = (row: ProjectRow) =>
    setConfirm({
      title: `Delete ${row.name}?`,
      description: `The ${THING} and everything in it is removed from this browser.${also(p.unseenParts(row.id))} You can undo it for 10 seconds.`,
      confirmLabel: "Delete",
      onConfirm: () => remove(row),
    });
  return { ask, dialog: <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} /> };
}
