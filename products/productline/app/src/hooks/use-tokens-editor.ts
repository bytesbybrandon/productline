import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const LEAVE = "The tokens file has a problem, so your last changes to it are not applied. Leave without them?";

/** On a phone the editor is the lower half of the window, under the screens (frontline-parts.css). */
export const belowScreens = (pane: Element) => getComputedStyle(pane).position === "fixed";

/** Whether the open model's tokens file is being edited, in the place of the model's text. Another model closes it. */
export function useTokensEditor(model: number, pane: { hidden: boolean; hide: (on: boolean) => void }, playing: boolean) {
  const [at, setAt] = useState<number | null>(null);
  const open = at === model;
  const away = pane.hidden || open;
  /** The text in the editor is not applied, because it has a problem. */
  const unapplied = useRef(false);
  /** The button that opened it, which gets the focus back. */
  const by = useRef("edit-look");
  useEffect(() => {
    if (!open) return;
    const leaving = (e: BeforeUnloadEvent) => { if (unapplied.current) e.preventDefault(); };
    addEventListener("beforeunload", leaving);
    return () => {
      unapplied.current = false;
      removeEventListener("beforeunload", leaving);
    };
  }, [open]);
  return {
    open,
    /** The model's text is out of sight, and the same while a flow is played. */
    away,
    out: away || playing,
    unapplied,
    show: () => {
      by.current = document.activeElement?.id === "tokens-button" ? "tokens-button" : "edit-look";
      flushSync(() => {
        pane.hide(false);
        setAt(model);
      });
      const title = document.getElementById("tokens-h");
      if (!title) return;
      title.focus(); // it can be open already, and out of sight
      if (belowScreens(title.closest(".tokens-pane")!)) document.querySelector(".board .gen")?.scrollIntoView();
    },
    close: () => {
      flushSync(() => setAt(null));
      // The tokens menu is there only in the full design.
      (document.getElementById(by.current) ?? document.getElementById("edit-look"))?.focus();
    },
    /** Closes it without a press on it, for the text that has to be seen. */
    leave: () => setAt(null),
    sure: () => !unapplied.current || confirm(LEAVE),
  };
}
