import { reportError } from "@/lib/report-error";

export const REJECTED_KEY = "archline.document.rejected";

/** Keeps a copy of the saved text under `key` that the engine refused, so nothing the user made is lost. Not a document store. Returns false when it couldn't. */
export function keepRejected(key: string): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) window.localStorage.setItem(REJECTED_KEY, raw);
    return true;
  } catch (error) {
    reportError(error, "the rejected document couldn't be kept");
    return false;
  }
}
