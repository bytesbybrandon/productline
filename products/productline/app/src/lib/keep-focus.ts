import { flushSync } from "react-dom";

const lost = () => !document.activeElement || document.activeElement === document.body;

/** Gives the focus to the first of these that is there and takes it. */
export function focusFirst(...places: (Element | string | null)[]) {
  for (const place of places) {
    const to = typeof place === "string" ? document.querySelector(place) : place;
    if (!to?.isConnected) continue;
    (to as HTMLElement).focus();
    if (document.activeElement === to) return;
  }
}

/** Makes a change that can take away what has the focus. It then goes to the first of these places, and not to the top of the page (#496). */
export function keepFocus(change: () => void, ...places: string[]) {
  const had = !lost();
  flushSync(change);
  if (had && lost()) focusFirst(...places);
}
