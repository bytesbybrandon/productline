import { Toaster } from "sonner";
import "./app-toaster.css";

/** The ring of the app's other buttons; sonner's own is too faint. */
const RING = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** Toasts in the app's colours. The theme is fixed because archline is light only. */
export const AppToaster = () => (
  <Toaster
    theme="light"
    position="bottom-right"
    closeButton
    className="toaster group font-sans"
    toastOptions={{
      classNames: {
        toast:
          "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        description: "group-[.toast]:text-muted-foreground",
        actionButton: `group-[.toast]:bg-primary group-[.toast]:text-primary-foreground ${RING}`,
        closeButton: RING,
        cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
      },
    }}
  />
);
