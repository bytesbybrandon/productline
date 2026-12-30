import { Button } from "@/components/ui/button";

/**
 * The saved document that didn't open, offered as the file it was stored as (#465).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 2 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e refused-copy.spec.ts reaches it; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function RefusedCopy({ reason, onDownload, onHide, onDelete }: { reason: string | null; onDownload: () => void; onHide: () => void; onDelete: () => void }) {
  return (
    <div role="alert" className="px-4 pt-3" data-testid="refused-copy">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/30 bg-[var(--al-error-bg)] px-3 py-2 text-sm text-destructive">
        <p>Your saved document couldn't be restored{reason && `: ${reason}`}. Download it first if you want to keep it.</p>
        <Button size="sm" variant="outline" className="rounded-xl" onClick={onDownload}>
          Download the saved copy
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
