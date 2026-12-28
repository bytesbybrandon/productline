import type { Texts } from "@/lib/document-tab";
import { reportError } from "@/lib/report-error";

/** The texts with an error that belong to the other copy, as JSON: no document can hold them, so this is not a document store. */
const OTHER_TEXTS_KEY = "archline.document.other.texts";

/** The texts kept with that copy, as they are stored, or null. */
export function readOtherTexts(): string | null {
  try {
    return window.localStorage.getItem(OTHER_TEXTS_KEY);
  } catch {
    return null;
  }
}

/** Keeps them, or takes them away with null. Returns false when it couldn't. */
export function putOtherTexts(raw: string | null) {
  try {
    if (raw === null) window.localStorage.removeItem(OTHER_TEXTS_KEY);
    else window.localStorage.setItem(OTHER_TEXTS_KEY, raw);
    return true;
  } catch (error) {
    reportError(error, "the text with an error couldn't be kept");
    return false;
  }
}

/** Those texts by their box; nothing when there are none or they can't be read. */
export function textsIn(raw: string | null): Texts {
  try {
    return (JSON.parse(raw ?? "null") ?? {}) as Texts;
  } catch {
    return {};
  }
}
