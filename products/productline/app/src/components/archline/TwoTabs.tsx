import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { useArchlineDocument } from "@/hooks/use-archline-document";

/**
 * The question when two tabs changed the document. Only an answer closes it, and it lies over the links that leave the page (spec 014 FR-003).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 3 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e two-tabs.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ClashDialog({ d }: { d: ReturnType<typeof useArchlineDocument> }) {
  return (
    <AlertDialog open={d.clash}>
      <AlertDialogContent className="rounded-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Two versions of this document</AlertDialogTitle>
          <AlertDialogDescription>Another tab changed this document too. The one you don't choose is kept as a copy.</AlertDialogDescription>
        </AlertDialogHeader>
        {!d.storageOk && (
          <p role="alert" className="text-sm text-destructive">
            This browser couldn't save (storage is full or unavailable), so nothing was replaced. Download this tab's document, then reload to open the other one.
          </p>
        )}
        <AlertDialogFooter>
          {!d.storageOk && (
            <Button variant="outline" className="rounded-xl" onClick={d.exportDocument}>
              Download
            </Button>
          )}
          <AlertDialogCancel className="rounded-xl" onClick={d.loadOther}>
            Load the other
          </AlertDialogCancel>
          <AlertDialogAction className="rounded-xl" onClick={d.keepMine}>
            Keep mine
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The document that was not chosen, offered as a file (spec 014 FR-004).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 1 counted by hand; target <= 15
 * - Branch Coverage: 100% (no branches); target >= 70%
 * - CRAP Score: 1.0; threshold <= 25
 * - Caching: none
 */
export function OtherCopy({ onDownload, onHide, onDelete }: { onDownload: () => void; onHide: () => void; onDelete: () => void }) {
  return (
    <div role="status" className="px-4 pt-3" data-testid="other-copy">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-accent/50 px-3 py-2 text-sm text-accent-foreground">
        <p>Two tabs changed the document. The one that was not chosen is kept as a copy.</p>
        <Button size="sm" variant="outline" className="rounded-xl" onClick={onDownload}>
          Download the copy
        </Button>
        <Button size="sm" variant="ghost" className="rounded-xl" onClick={onHide}>
          Hide
        </Button>
        <Button size="sm" variant="ghost" className="rounded-xl" onClick={onDelete}>
          Delete the copy
        </Button>
      </div>
    </div>
  );
}
