import { decodeDocument, decodeShare, encodeDocument, parse, webDocumentStore, type ArchDocument } from "@/lib/archline";
import type { Stored, TabStore } from "@/lib/document-tab";
import { keepRejected } from "@/lib/rejected-document";
import { reportError } from "@/lib/report-error";
import { SHARE_PREFIX, shareHash } from "@/lib/share-link";
import type { Notice } from "@/lib/notice";

export const STORAGE_KEY = "archline.document";

/** The document that was not chosen when two tabs clashed, as an exported file holds it (spec 014 FR-004). */
export const OTHER_KEY = "archline.document.other";

// The revision is saved in front of the document's own fields and taken off before the codec, which refuses a field it does not know,
// so exported files and share links never hold it (spec 014 FR-008).
const REVISION = /^\{"rev":(\d+),/;
const split = (raw: string): Stored => {
  const m = REVISION.exec(raw);
  return m ? { rev: Number(m[1]), text: `{${raw.slice(m[0].length)}` } : { rev: 0, text: raw };
};
const revised = (rev: number) =>
  ({
    getItem: (key: string) => {
      const raw = localStorage.getItem(key);
      return raw === null ? null : split(raw).text;
    },
    setItem: (key: string, text: string) => localStorage.setItem(key, `{"rev":${rev},${text.slice(1)}`),
  }) as Storage;

// Storage is looked up on every call, so a browser that blocks it gives a failed result, not a crash at startup.
const storeAt = (rev: number) => webDocumentStore(() => revised(rev), { parse });
const others = webDocumentStore(() => localStorage, { parse });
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

function readRaw(key: string): string | null | "failed" {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    reportError(error, "browser storage couldn't be read");
    return "failed";
  }
}

const saved = (r: { ok: boolean; error?: unknown }, what: string) => {
  if (!r.ok) reportError(r.error, what);
  return r.ok;
};

/** The browser's copy, as one tab reads and writes it. A full or blocked storage gives false; the app keeps working in memory. */
export const tabStore: TabStore<ArchDocument> = {
  read() {
    const raw = readRaw(STORAGE_KEY);
    return raw === null || raw === "failed" ? raw : split(raw);
  },
  decode(text) {
    const r = decodeDocument(text);
    return r.ok ? r.value : null;
  },
  encode: encodeDocument,
  write: (rev, doc) => saved(storeAt(rev).save(STORAGE_KEY, doc), "the document couldn't be saved"),
  keep: (doc) => saved(others.save(OTHER_KEY, doc), "the other document couldn't be kept"),
  setAside: () => keepRejected(STORAGE_KEY),
};

/** The kept other copy's text, or null. */
export const readOther = () => {
  const raw = readRaw(OTHER_KEY);
  return raw === "failed" ? null : raw;
};

export function shareHashFromLocation(): string | null {
  const hash = window.location.hash;
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}

export function clearShareHash() {
  const url = window.location.pathname + window.location.search;
  window.history.replaceState(null, "", url);
}

/** `baseline` is what opens when nothing valid is saved or shared. */
export function loadInitial(baseline: ArchDocument): InitialLoad {
  const stored = storeAt(0).load(STORAGE_KEY);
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

  const raw = storedDoc ? tabStore.read() : null;
  const saved = raw === "failed" ? null : raw;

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
