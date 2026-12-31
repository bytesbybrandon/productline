import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { metrics, project, decodeShare, importEventline, withModel, type ArchDocument, type Archline, type ImportedDraft, type Result, type SourceInfo } from "@/lib/archline";
import { useEngine } from "@/hooks/use-engine";
import { createDocumentTab, type DocumentTab, type Texts } from "@/lib/document-tab";
import { readOtherTexts, textsIn } from "@/lib/other-texts";
import { readRejected } from "@/lib/rejected-document";
import { SHARE_LIMIT } from "@/lib/share-link";
import {
  clearShareHash,
  deleteRejected,
  download,
  downloadDocument,
  loadInitial,
  readOther,
  refusalOf,
  removeOther,
  shareHashFromLocation,
  shareUrl,
  tabStore,
  type InitialLoad,
  type Notice,
} from "@/lib/persistence";

export type { Notice };

interface OpenTab {
  tab: DocumentTab<ArchDocument>;
  texts: TextBoxes;
  init: InitialLoad;
  subscribe: (f: () => void) => () => void;
  deleteOther: (text: string, texts: string | null) => void;
  deleteRefused: (text: string) => void;
  close: () => void;
}

// The drawing follows a text this long after its last key, and a run of typing ends after this long without one (spec 091 FR-001, FR-004).
const REDRAW_MS = 140;
const RUN_MS = 2000;

/**
 * One of the two texts as typed. archline's document cannot hold a text with an error, so that text waits here and is not saved
 * (spec 091 FR-005, FR-010). `make` is the document that follows from a text, made from the one before the run.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (runs once per pause in typing)
 * - Complexity: O(L + model) per pause, the engine's editArch or updateModel
 * - Cyclomatic Complexity (CC): 3, in apply, counted by hand; target <= 12
 * - Branch Coverage: not measured by node --test; e2e arch-text.spec.ts and model-text.spec.ts reach each branch; target >= 80%
 * - CRAP Score: 3.0 at full coverage; threshold <= 15
 * - Caching: none
 */
function textBox(tab: DocumentTab<ArchDocument>, changed: () => void, make: (start: ArchDocument, text: string) => Result<ArchDocument>) {
  let typed: string | null = null; // null while the box shows the document's text
  let problem: string | null = null;
  let applying: ReturnType<typeof setTimeout> | undefined;
  let ending: ReturnType<typeof setTimeout> | undefined;
  const apply = () => {
    clearTimeout(applying);
    if (typed === null) return;
    const r = make(tab.runStart(), typed);
    problem = r.ok ? null : r.error.message;
    if (r.ok) {
      typed = null;
      tab.type(r.value);
    }
    changed();
  };
  return {
    typed: () => typed,
    problem: () => problem,
    type(text: string) {
      typed = text;
      clearTimeout(applying);
      clearTimeout(ending);
      applying = setTimeout(apply, REDRAW_MS);
      ending = setTimeout(tab.endRun, RUN_MS);
      changed();
    },
    apply,
    /** Puts the document's text back in the box. */
    drop() {
      typed = problem = null;
      changed();
    },
    /** Applies and saves what can be; whether the text holds nothing more. */
    settle() {
      apply();
      clearTimeout(ending);
      tab.endRun();
      return typed === null;
    },
  };
}
type TextBox = ReturnType<typeof textBox>;

/** A model's name follows its text while it is the text's own; one from a file or an example stays (spec 091 FR-006). */
function nameToKeep(source: SourceInfo | undefined) {
  const own = source?.text === undefined ? null : importEventline(source.text);
  return own?.ok && own.value.source.name === source!.name ? undefined : source?.name;
}

function followModel(engine: Archline, start: ArchDocument, text: string): Result<ArchDocument> {
  if (!text && !start.draft) return { ok: true, value: start };
  const r = importEventline(text, nameToKeep(start.draft?.source));
  return r.ok ? withModel(engine, start, r.value) : r;
}

/** The two texts of the tab. A run of typing is about one of them, so typing in the other ends it. */
function textBoxes(engine: Archline, tab: DocumentTab<ArchDocument>, changed: () => void) {
  const arch = textBox(tab, changed, (start, text) => engine.editArch(start, text));
  const model = textBox(tab, changed, (start, text) => followModel(engine, start, text));
  let last = arch;
  const typeIn = (box: TextBox) => (text: string) => {
    if (last !== box) last.settle();
    last = box;
    box.type(text);
  };
  return {
    arch,
    model,
    typeArch: typeIn(arch),
    typeModel: typeIn(model),
    /** Whether a text is in no document yet. */
    waiting: () => arch.typed() !== null || model.typed() !== null,
    /** Those texts, by their box. */
    held: (): Texts => ({ ...(arch.typed() !== null && { arch: arch.typed()! }), ...(model.typed() !== null && { model: model.typed()! }) }),
    settle() {
      last.settle();
      return arch.typed() === null && model.typed() === null;
    },
    /** Puts back the text of each box whose text in the document is another one now. */
    follow(before: ArchDocument, now: ArchDocument, whole = false) {
      if (whole || now.arch !== before.arch) arch.drop();
      if (whole || now.draft?.source.text !== before.draft?.source.text) model.drop();
    },
    /** A text with an error goes first, with the run it belongs to; one in the other box, out of sight, only after every step. */
    undo() {
      last.apply();
      const running = tab.runStart() !== tab.view.present;
      const other = last === arch ? model : arch;
      if (last.typed() !== null) {
        last.drop();
        if (running) tab.undo();
      } else if (tab.view.past.length) tab.undo();
      else other.drop();
    },
  };
}
type TextBoxes = ReturnType<typeof textBoxes>;

/** Reads storage and the share link, and follows the other tabs until it is closed. */
function openTab(engine: Archline): OpenTab {
  const readers = new Set<() => void>();
  const changed = () => readers.forEach((f) => f());
  const init = loadInitial(engine.initialState());
  const tab = createDocumentTab(tabStore, { ...init, failed: !init.storageAvailable }, changed);
  const texts = textBoxes(engine, tab, changed);
  const onStorage = () => {
    const before = tab.view.present;
    tab.heard(texts.waiting());
    texts.follow(before, tab.view.present);
    changed(); // the other copy may be new or deleted
  };
  const onLeave = (e: BeforeUnloadEvent) => {
    if (!texts.settle() || tab.view.unsaved) e.preventDefault();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("beforeunload", onLeave);
  window.addEventListener("pagehide", texts.settle);
  return {
    tab,
    texts,
    init,
    subscribe: (f) => {
      readers.add(f);
      return () => readers.delete(f);
    },
    deleteOther: (text, texts) => {
      removeOther(text, texts);
      changed(); // the other tabs hear it as a storage event
    },
    deleteRefused: (text) => {
      deleteRejected(text);
      changed();
    },
    close: () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("pagehide", texts.settle);
    },
  };
}

// One tab each time the app opens, including when returning from the site.
let current: OpenTab | null = null;

const shareLinkFor = (doc: ArchDocument) => ({ url: shareUrl(doc), limit: SHARE_LIMIT });

/**
 * archline's document in this tab: saved at once, followed from the other tabs, and with the question when two of them clash (spec 014).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(z) per change where z = document size, and the engine's projection
 * - Cyclomatic Complexity (CC): 2 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e two-tabs.spec.ts and save-and-share.spec.ts cover it; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: the view and the metrics through useMemo
 */
export function useArchlineDocument(onNotice: (n: Notice) => void) {
  const engine = useEngine();
  const { tab, texts, init, subscribe, deleteOther, deleteRefused } = (current ??= openTab(engine));
  const { present: doc, past, future, failed, clash } = useSyncExternalStore(subscribe, () => tab.view);
  const other = useSyncExternalStore(subscribe, readOther);
  const otherTexts = useSyncExternalStore(subscribe, readOtherTexts);
  const refused = useSyncExternalStore(subscribe, readRejected);
  const refusal = useMemo(() => (refused === null ? null : refusalOf(refused)), [refused]);
  const typed = useSyncExternalStore(subscribe, texts.arch.typed);
  const archProblem = useSyncExternalStore(subscribe, texts.arch.problem);
  const typedModel = useSyncExternalStore(subscribe, texts.model.typed);
  const modelProblem = useSyncExternalStore(subscribe, texts.model.problem);
  const noticeRef = useRef(onNotice);
  noticeRef.current = onNotice;

  const view = useMemo(() => project(doc), [doc]);
  const stats = useMemo(() => metrics(doc, view), [doc, view]);

  // Startup notice (share link).
  useEffect(() => {
    if (init.notice) noticeRef.current(init.notice);
    if (init.shared) tab.save();
    Object.assign(init, { notice: undefined, shared: false }); // said and done once, also when an unsaved tab is opened again
    return () => {
      // The site's pages are in the same page load, so work that is not saved waits here for the visitor's return.
      if (!texts.settle() || tab.view.unsaved) return;
      current?.close();
      current = null;
    };
  }, [init, tab, texts]);

  useEffect(() => {
    if (!failed) return;
    noticeRef.current({
      tone: "error",
      message: init.storageAvailable
        ? "Couldn't save to browser storage (full or unavailable). Your work stays in memory; export to keep it."
        : "Browser storage is unavailable. archline keeps working in memory; export to keep your work.",
    });
  }, [failed, init]);

  // A share link opened while the app is already running.
  useEffect(() => {
    const onHash = () => {
      const hash = shareHashFromLocation();
      if (hash === null) return;
      clearShareHash();
      const r = decodeShare(hash);
      if (!texts.settle()) {
        noticeRef.current({ tone: "error", message: "The share link was not opened: correct or download the text with the error first, because it is not saved." });
      } else if (r.ok) {
        tab.commit(r.value);
        noticeRef.current({ tone: "info", message: "Opened a shared document. Undo returns to the previous one." });
      } else {
        noticeRef.current({ tone: "error", message: `The share link couldn't be opened; nothing changed. ${r.error.message}` });
      }
    };
    onHash(); // an unsaved tab opened again by a share link
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [tab, texts]);

  const commit = (next: ArchDocument, whole = false) => {
    texts.follow(doc, next, whole);
    tab.commit(next);
  };
  // Redo waits for a text with an error, because nothing could bring that text back.
  const redo = () => {
    if (texts.settle()) tab.redo();
  };

  return {
    doc,
    view,
    stats,
    commit,
    archText: typed ?? doc.arch,
    archProblem,
    archUnsaved: archProblem !== null,
    typeArch: texts.typeArch,
    leaveArch: texts.settle,
    model: { text: typedModel ?? doc.draft?.source.text ?? "", problem: modelProblem, type: texts.typeModel, leave: texts.settle },
    undo: texts.undo,
    redo,
    canUndo: past.length > 0 || typed !== null || typedModel !== null,
    canRedo: future.length > 0 && archProblem === null && modelProblem === null,
    storageOk: !failed,
    clash,
    keepMine: tab.keepMine,
    loadOther: () => {
      // Only what is kept may go from its box.
      if (tab.loadOther(texts.held())) texts.follow(doc, doc, true);
    },
    /** The kept other copy's text with the texts kept beside it, as one value to tell copies apart, or null. */
    other: other === null ? null : other + (otherTexts ?? ""),
    otherTexts: textsIn(otherTexts),
    downloadOther: () => other !== null && download(other, "archline-other-copy.json"),
    deleteOther: () => other !== null && deleteOther(other, otherTexts),
    /** The saved text that didn't open, as it was stored, and why; or null. */
    refused,
    refusal,
    downloadRefused: () => refused !== null && download(refused, "archline-saved-document.json"),
    deleteRefused: () => refused !== null && deleteRefused(refused),
    exportDocument: () => downloadDocument(doc),
    /** What this tab holds in a box and in no document. */
    held: texts.held(),
    shareLinkFor,
  };
}
