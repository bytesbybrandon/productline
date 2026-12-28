import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { LinkProblem } from "@/hooks/use-copy-link";

/** The link to copy by hand, or the file to send where no link can hold the project (spec 084 User Story 1.5 and 1.7). */
export function LinkDialog({ state, onClose, onFile }: { state: LinkProblem; onClose: () => void; onFile: () => void }) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-2xl" data-testid="link-dialog">
        <DialogHeader>
          <DialogTitle>{state?.kind === "by-hand" ? "Copy the link" : "This project is too big for a link"}</DialogTitle>
          <DialogDescription>
            {state?.kind === "by-hand"
              ? `The browser did not let the page copy, so copy it yourself. ${state.about}`
              : "productline opens links up to 1 MB, and nothing was copied. Send the project file instead."}
          </DialogDescription>
        </DialogHeader>
        {state?.kind === "by-hand" && (
          <Input readOnly autoFocus value={state.url} aria-label="Link" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
        )}
        <DialogFooter>
          <Button variant="outline" className="rounded-xl" onClick={onClose}>
            Close
          </Button>
          <Button
            className="rounded-xl"
            onClick={() => {
              onFile();
              onClose();
            }}
          >
            Project file
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
