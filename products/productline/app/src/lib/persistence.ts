import { decodeDocument, decodeShare, encodeDocument, parse, webDocumentStore, type ArchDocument, type Result } from "@/lib/archline";
import type { Stored, TabStore, Texts } from "@/lib/document-tab";
import { keepRejected } from "@/lib/rejected-document";
import { reportError } from "@/lib/report-error";
import { SHARE_PREFIX, shareHash } from "@/lib/share-link";
import type { Notice } from "@/lib/notice";

export const STORAGE_KEY = "archline.document";

/** The document that was not chosen when two tabs clashed, as an exported file holds it (spec 014 FR-004). */
export const OTHER_KEY = "archline.document.other";

/** The texts with an error that belong to that copy, as JSON: no document can hold them. */
export const OTHER_TEXTS_KEY = "archline.document.other.texts";

// Storage is looked up on every call, so a browser that blocks it gives a failed result, not a crash at startup.
const store = webDocumentStore(() => localStorage, { parse });
const STORAGE_FAILURES = ["storage-unavailable", "storage-full"];

export type { Notice };

export interface InitialLoad {
  doc: ArchDocument;
  /** A valid document that was in storage but got replaced by a share link; kept for undo. */
  previous?: ArchDocument;
  /** What storage holds, when it could be read. */
  saved: Stored | null;
  /** A share link was opened, which is a change to save. */
  shared: boolean;
  notice?: Notice;
  storageAvailable: boolean;
}

function peek(key: string): Stored | null | "failed" {
  const r = store.peek(key);
  if (r.ok) return r.value;
  reportError(r.error, "browser storage couldn't be read");
  return "failed";
}

const saved = (r: { ok: boolean; error?: unknown }, what: string) => {
  if (!r.ok) reportError(r.error, what);
  return r.ok;
};

/** The browser's copy, as one tab reads and writes it. A full or blocked storage gives false; the app keeps working in memory. */
export const tabStore: TabStore<ArchDocument> = {
  read: () => peek(STORAGE_KEY),
  decode(text) {
    const r = decodeDocument(text);
    return r.ok ? r.value : null;
  },
  encode: encodeDocument,
  write: (rev, doc) => saved(store.save(STORAGE_KEY, doc, rev), "the document couldn't be saved"),
  keep(doc, texts = {}) {
    const before = readOtherTexts();
    const next = Object.keys(texts).length ? JSON.stringify(texts) : null;
    // The earlier copy goes last, and its texts come back when the document does not fit, so a full storage loses neither.
    if (next !== null && !putOtherTexts(next)) return false;
    if (!saved(store.save(OTHER_KEY, doc), "the other document couldn't be kept")) {
      if (next !== null) putOtherTexts(before);
      return false;
    }
    if (next === null) putOtherTexts(null);
    return true;
  },
  setAside: () => keepRejected(STORAGE_KEY),
};

/** The kept other copy's text, or null. It is read on every render, so a blocked storage is reported by the document's own read only. */
export const readOther = () => {
  const r = store.peek(OTHER_KEY);
  return r.ok ? (r.value?.text ?? null) : null;
};

/** The texts kept with that copy, as they are stored, or null. */
export function readOtherTexts(): string | null {
  try {
    return localStorage.getItem(OTHER_TEXTS_KEY);
  } catch {
    return null;
  }
}

function putOtherTexts(raw: string | null) {
  try {
    if (raw === null) localStorage.removeItem(OTHER_TEXTS_KEY);
    else localStorage.setItem(OTHER_TEXTS_KEY, raw);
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

/** Deletes the other copy, unless another clash has replaced `text` since the person was asked. */
export function removeOther(text: string, texts: string | null) {
  if (readOther() !== text || readOtherTexts() !== texts) return;
  if (saved(store.remove(OTHER_KEY), "the other copy couldn't be deleted")) putOtherTexts(null);
}

export function shareHashFromLocation(): string | null {
  const hash = window.location.hash;
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}

export function clearShareHash() {
  const url = window.location.pathname + window.location.search;
  window.history.replaceState(null, "", url);
}

/** One read for both, so the document on screen is the one this tab's next save is checked against. */
function loadStored(): { stored: Result<ArchDocument | null>; saved: Stored | null } {
  const kept = store.peek(STORAGE_KEY);
  if (!kept.ok) return { stored: kept, saved: null };
  if (!kept.value) return { stored: { ok: true, value: null }, saved: null };
  const stored = decodeDocument(kept.value.text);
  return { stored, saved: stored.ok ? kept.value : null };
}

/** `baseline` is what opens when nothing valid is saved or shared. */
export function loadInitial(baseline: ArchDocument): InitialLoad {
  const { stored, saved } = loadStored();
  const storageAvailable = stored.ok || !STORAGE_FAILURES.includes(stored.error.code);
  if (!storageAvailable) reportError(stored.error, "browser storage couldn't be read");

  let storedDoc: ArchDocument | undefined;
  let storedNotice: Notice | undefined;
  if (stored.ok) storedDoc = stored.value ?? undefined;
  else if (storageAvailable) {
    keepRejected(STORAGE_KEY);
    storedNotice = {
      tone: "error",
      message: `Your saved document couldn't be restored, so the baseline is shown. ${stored.error.message}`,
    };
  }

  const hash = shareHashFromLocation();
  if (hash !== null) {
    clearShareHash();
    const r = decodeShare(hash);
    if (r.ok) {
      return {
        doc: r.value,
        previous: storedDoc,
        saved,
        shared: true,
        notice: {
          tone: "info",
          message: storedDoc
            ? "Opened a shared document. Undo returns to the one you had before."
            : "Opened a shared document.",
        },
        storageAvailable,
      };
    }
    return {
      doc: baseline,
      previous: storedDoc,
      saved,
      shared: false,
      notice: { tone: "error", message: `The share link couldn't be opened, so the baseline is shown. ${r.error.message}` },
      storageAvailable,
    };
  }

  if (storedDoc) return { doc: storedDoc, saved, shared: false, storageAvailable };
  return { doc: baseline, saved, shared: false, notice: storedNotice, storageAvailable };
}

export function shareUrl(doc: ArchDocument): string {
  const { origin, pathname, search } = window.location;
  const page = `${origin}${pathname}${search}`;
  return `${page}${shareHash(doc, page)}`;
}

export function downloadDocument(doc: ArchDocument) {
  const name = doc.draft?.source?.name ?? "baseline";
  const slug = String(name).replace(/[^a-z0-9-_]+/gi, "-").toLowerCase();
  // The saved shape, so the file opens again through decodeDocument.
  download(encodeDocument(doc), `archline-${slug}.json`);
}

export function download(text: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
