import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { metrics, project, decodeShare, type ArchDocument, type Archline } from "@/lib/archline";
import { useEngine } from "@/hooks/use-engine";
import { createDocumentTab, type DocumentTab } from "@/lib/document-tab";
import { SHARE_LIMIT } from "@/lib/share-link";
import {
  clearShareHash,
  download,
  downloadDocument,
  loadInitial,
  readOther,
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
  arch: ArchText;
  init: InitialLoad;
  subscribe: (f: () => void) => () => void;
  deleteOther: (text: string) => void;
  close: () => void;
}

// The drawing follows a text this long after its last key, and a run of typing ends after this long without one (spec 091 FR-001, FR-004).
const REDRAW_MS = 140;
const RUN_MS = 2000;

/**
 * The `.arch` text as typed. archline's document cannot hold a text with an error, so that text waits here and is not saved
 * (spec 091 FR-005, FR-010).
 *
 * # Performance & Risk Budget
 * - Tier: P1 (runs once per pause in typing)
 * - Complexity: O(L + model) per pause, the engine's editArch
 * - Cyclomatic Complexity (CC): 3, in apply, counted by hand; target <= 12
 * - Branch Coverage: not measured by node --test; e2e arch-text.spec.ts reaches each branch; target >= 80%
 * - CRAP Score: 3.0 at full coverage; threshold <= 15
 * - Caching: none
 */
function archText(engine: Archline, tab: DocumentTab<ArchDocument>, changed: () => void) {
  let typed: string | null = null; // null while the box shows the document's text
  let problem: string | null = null;
  let applying: ReturnType<typeof setTimeout> | undefined;
  let ending: ReturnType<typeof setTimeout> | undefined;
  const apply = () => {
    clearTimeout(applying);
    if (typed === null) return;
    const r = engine.editArch(tab.runStart(), typed);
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
      tab.endRun();
      return typed === null;
    },
  };
}
type ArchText = ReturnType<typeof archText>;

/** Reads storage and the share link, and follows the other tabs until it is closed. */
function openTab(engine: Archline): OpenTab {
  const readers = new Set<() => void>();
  const changed = () => readers.forEach((f) => f());
  const init = loadInitial(engine.initialState());
  const tab = createDocumentTab(tabStore, { ...init, failed: !init.storageAvailable }, changed);
  const arch = archText(engine, tab, changed);
  const onStorage = () => {
    const { arch: before } = tab.view.present;
    tab.heard(arch.typed() !== null);
    if (tab.view.present.arch !== before) arch.drop();
    changed(); // the other copy may be new or deleted
  };
  const onLeave = (e: BeforeUnloadEvent) => {
    if (!arch.settle() || tab.view.unsaved) e.preventDefault();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("beforeunload", onLeave);
  window.addEventListener("pagehide", arch.settle);
  return {
    tab,
    arch,
    init,
    subscribe: (f) => {
      readers.add(f);
      return () => readers.delete(f);
    },
    deleteOther: (text) => {
      removeOther(text);
      changed(); // the other tabs hear it as a storage event
    },
    close: () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("pagehide", arch.settle);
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
  const { tab, arch, init, subscribe, deleteOther } = (current ??= openTab(engine));
  const { present: doc, past, future, failed, clash } = useSyncExternalStore(subscribe, () => tab.view);
  const other = useSyncExternalStore(subscribe, readOther);
  const typed = useSyncExternalStore(subscribe, arch.typed);
  const archProblem = useSyncExternalStore(subscribe, arch.problem);
  const noticeRef = useRef(onNotice);
  noticeRef.current = onNotice;

  const view = useMemo(() => project(doc), [doc]);
  const stats = useMemo(() => metrics(doc, view), [doc, view]);

  // Startup notice (share link, rejected saved document).
  useEffect(() => {
    if (init.notice) noticeRef.current(init.notice);
    if (init.shared) tab.save();
    Object.assign(init, { notice: undefined, shared: false }); // said and done once, also when an unsaved tab is opened again
    return () => {
      // The site's pages are in the same page load, so work that is not saved waits here for the visitor's return.
      if (!arch.settle() || tab.view.unsaved) return;
      current?.close();
      current = null;
    };
  }, [init, tab, arch]);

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
      if (!arch.settle()) {
        noticeRef.current({ tone: "error", message: "The share link was not opened: correct or download the architecture text first, because it is not saved." });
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
  }, [tab, arch]);

  const commit = (next: ArchDocument, whole = false) => {
    if (whole || next.arch !== doc.arch) arch.drop();
    tab.commit(next);
  };
  // A text with an error is the newest thing typed, so Undo takes it away first, together with the run it belongs to.
  const undo = () => {
    arch.apply();
    const only = arch.typed() !== null && tab.runStart() === tab.view.present;
    arch.drop();
    if (!only) tab.undo();
  };
  // Redo waits for a text with an error, because nothing could bring that text back.
  const redo = () => {
    if (arch.settle()) tab.redo();
  };

  return {
    doc,
    view,
    stats,
    commit,
    archText: typed ?? doc.arch,
    archProblem,
    archUnsaved: archProblem !== null,
    typeArch: arch.type,
    leaveArch: arch.settle,
    undo,
    redo,
    canUndo: past.length > 0 || typed !== null,
    canRedo: future.length > 0 && archProblem === null,
    storageOk: !failed,
    clash,
    keepMine: tab.keepMine,
    loadOther: () => {
      arch.drop();
      tab.loadOther();
    },
    /** The kept other copy's text, or null. */
    other,
    downloadOther: () => other !== null && download(other, "archline-other-copy.json"),
    deleteOther,
    exportDocument: () => downloadDocument(doc),
    shareLinkFor,
  };
}
