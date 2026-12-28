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
  init: InitialLoad;
  subscribe: (f: () => void) => () => void;
  deleteOther: (text: string) => void;
  close: () => void;
}

/** Reads storage and the share link, and follows the other tabs until it is closed. */
function openTab(engine: Archline): OpenTab {
  const readers = new Set<() => void>();
  const changed = () => readers.forEach((f) => f());
  const init = loadInitial(engine.initialState());
  const tab = createDocumentTab(tabStore, { ...init, failed: !init.storageAvailable }, changed);
  const onStorage = () => {
    tab.heard();
    changed(); // the other copy may be new or deleted
  };
  const onLeave = (e: BeforeUnloadEvent) => {
    if (tab.view.unsaved) e.preventDefault();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("beforeunload", onLeave);
  return {
    tab,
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
  const { tab, init, subscribe, deleteOther } = (current ??= openTab(engine));
  const { present: doc, past, future, failed, clash } = useSyncExternalStore(subscribe, () => tab.view);
  const other = useSyncExternalStore(subscribe, readOther);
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
      if (tab.view.unsaved) return;
      current?.close();
      current = null;
    };
  }, [init, tab]);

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
      if (r.ok) {
        tab.commit(r.value);
        noticeRef.current({ tone: "info", message: "Opened a shared document. Undo returns to the previous one." });
      } else {
        noticeRef.current({ tone: "error", message: `The share link couldn't be opened; nothing changed. ${r.error.message}` });
      }
    };
    onHash(); // an unsaved tab opened again by a share link
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [tab]);

  return {
    doc,
    view,
    stats,
    commit: tab.commit,
    undo: tab.undo,
    redo: tab.redo,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    storageOk: !failed,
    clash,
    keepMine: tab.keepMine,
    loadOther: tab.loadOther,
    /** The kept other copy's text, or null. */
    other,
    downloadOther: () => other !== null && download(other, "archline-other-copy.json"),
    deleteOther,
    exportDocument: () => downloadDocument(doc),
    shareLinkFor,
  };
}
