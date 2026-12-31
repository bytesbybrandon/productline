import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/archline/ConfirmDialog";
import { RefusedCopy } from "@/components/archline/RefusedCopy";
import { ClashDialog, OtherCopy } from "@/components/archline/TwoTabs";
import { Workspace, type WorkspaceProps } from "@/components/archline/Workspace";
import { useCopyForAi } from "@/hooks/use-copy-for-ai";
import { useArchlineDocument } from "@/hooks/use-archline-document";
import { keepFocus } from "@/lib/keep-focus";

type OnNotice = Parameters<WorkspaceProps["useDocument"]>[0];

/**
 * archline's workspace page: the workspace on the document archline saves in browser storage, and what it asks when two tabs clash.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 9 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e two-tabs.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Index = () => {
  // The workspace shows the notices, so it hands its function over while it renders.
  const notify = useRef<OnNotice>(() => {});
  const d = useArchlineDocument((n) => notify.current(n));
  const [hidden, setHidden] = useState<string | null>(null);
  const [deletingRefused, setDeletingRefused] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [hiddenRefused, setHiddenRefused] = useState<string | null>(null);
  const { other, refused } = d;
  const forAi = useCopyForAi(
    () => ({ model: d.model.text, architecture: d.archText }),
    (title, description, failed) => void (failed ? toast.error : toast.success)(title, { description, duration: 10_000 }),
  );
  return (
    <>
      <Workspace
        useDocument={(onNotice) => {
          notify.current = onNotice;
          return d;
        }}
        documentActions
        onCopyForAi={forAi.ask}
        canvasNotice={
          <>
            {refused !== null && refused !== hiddenRefused && (
              <RefusedCopy reason={d.refusal} onDownload={d.downloadRefused} onHide={() => keepFocus(() => setHiddenRefused(refused), "#diagram-region")} onDelete={() => setDeletingRefused(refused)} />
            )}
            {other !== null && other !== hidden && (
              <OtherCopy texts={d.otherTexts} onDownload={d.downloadOther} onHide={() => keepFocus(() => setHidden(other), "#diagram-region")} onDelete={() => setDeleting(other)} />
            )}
          </>
        }
      />
      {/* It closes by itself when another clash replaces the copy it asks about. */}
      <ConfirmDialog
        request={
          deleting !== null && deleting === other
            ? {
                title: "Delete the copy?",
                description: "This removes the document that was not chosen from this browser. You can't undo this.",
                confirmLabel: "Delete",
                onConfirm: d.deleteOther,
              }
            : null
        }
        onClose={() => setDeleting(null)}
      />
      <ConfirmDialog
        request={
          deletingRefused !== null && deletingRefused === refused
            ? {
                title: "Delete the copy?",
                description: "The document that couldn't be restored is then gone from this browser. You can't undo this.",
                confirmLabel: "Delete",
                onConfirm: d.deleteRefused,
              }
            : null
        }
        onClose={() => setDeletingRefused(null)}
      />
      <ClashDialog d={d} />
      {forAi.dialog}
    </>
  );
};

export default Index;
