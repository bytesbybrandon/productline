import { reportError } from "@/lib/report-error";

export const REJECTED_KEY = "archline.document.rejected";

// A refused text that storage had no room to keep a second time. It is still under its own key, because nothing is saved over it.
let unkept: string | null = null;

/** Keeps a copy of the saved text under `key` that the engine refused, so nothing the user made is lost. Not a document store. Returns false when it couldn't. */
export function keepRejected(key: string): boolean {
  try {
    unkept = window.localStorage.getItem(key);
    if (unkept !== null) window.localStorage.setItem(REJECTED_KEY, unkept);
    unkept = null;
    return true;
  } catch (error) {
    reportError(error, "the rejected document couldn't be kept");
    return false;
  }
}

/** The refused text as it was stored, or null. */
export function readRejected(): string | null {
  try {
    return unkept ?? window.localStorage.getItem(REJECTED_KEY);
  } catch {
    return null;
  }
}

/** Deletes that text, and the one under `key` it was copied from, unless another refused text has replaced it since the person was asked. */
export function removeRejected(key: string, text: string) {
  if (readRejected() !== text) return;
  try {
    for (const k of [REJECTED_KEY, key]) if (window.localStorage.getItem(k) === text) window.localStorage.removeItem(k);
    unkept = null;
  } catch (error) {
    reportError(error, "the rejected document couldn't be deleted");
  }
}
