import type { RefObject } from "react";
import type { ConfirmRequest } from "@/components/archline/ConfirmDialog";

/** Asks before an attempt is given up, on the list and during it. */
export const giveUpRequest = (name: string, onConfirm: () => void): ConfirmRequest => ({
  title: "Give up this attempt?",
  description: `The clock stops, and ${name} stays as an ordinary model. It is not listed among the finished attempts.`,
  confirmLabel: "Give up",
  onConfirm,
});

/** After a dialog closed: the focus goes to `next`, because the button that opened it is gone. */
export const focusOn = (next: RefObject<HTMLElement | null>) => (e: Event) => {
  e.preventDefault();
  next.current?.focus();
};
