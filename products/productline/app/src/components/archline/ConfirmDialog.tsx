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
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** A second way to go on. */
  other?: { label: string; onConfirm: () => void };
}

/** `focusAfter` gives where the focus goes when the button that opened this is gone, else null. */
export function ConfirmDialog({ request, onClose, focusAfter }: { request: ConfirmRequest | null; onClose: () => void; focusAfter?: () => HTMLElement | null }) {
  return (
    <AlertDialog open={request !== null} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent
        className="rounded-2xl"
        onCloseAutoFocus={(e) => {
          const next = focusAfter?.();
          if (!next) return;
          e.preventDefault();
          next.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          <AlertDialogDescription>{request?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
          {request?.other && (
            <AlertDialogAction
              className={cn(buttonVariants({ variant: "outline" }), "mt-2 rounded-xl text-foreground sm:mt-0")}
              onClick={() => {
                request.other!.onConfirm();
                onClose();
              }}
            >
              {request.other.label}
            </AlertDialogAction>
          )}
          <AlertDialogAction
            className="rounded-xl"
            onClick={() => {
              request?.onConfirm();
              onClose();
            }}
          >
            {request?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
