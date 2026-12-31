import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { encodeDocument, metrics, parse, project as projectView, type ArchDocument } from "@/lib/archline";
import { useEngine } from "@/hooks/use-engine";
import {
  createHistory,
  writeBurst,
  turnOn,
  hide,
  addScreens as addScreensTo,
  hideScreens as hideScreensOf,
  setTokens as setTokensOf,
  screensOn,
  fileBase,
  modelName,
  archlineOffer,
  openArchitecture,
  withoutErrors,
  translate,
  shareLink,
  readLink,
  type Failure,
  type History,
  type Opened,
  type Part,
  type Practice,
  type ProjectPart,
  type ProjectRecord,
  type ProjectStore,
  type Shared,
  type Summary,
  type WriteResult,
} from "@/lib/project";
import type { BroughtIn } from "@/lib/project-files";
import { saveFile } from "@/lib/save-file";
import { projectStore as store, storeDeps, schedule, MODEL_KEY, INDEX_KEY } from "@/lib/project-store";
import { createParseCache } from "@/lib/model/parse-cache";
import { statusOf, type Status } from "@/lib/model/status";
import { placeAfter, placeIn, readAddress, writeAddress, type Side } from "@/lib/model/side";
import { START, type Profile } from "@/lib/model/findings";
import type { Shown } from "@/lib/model/contexts-view";
import type { Diagram } from "@/lib/model/board-view";
import { headOf, readLinkView, withSide, writeLinkView, type LinkView } from "@/lib/model/link-view";
import { tooLarge, type Large } from "@/lib/model/too-large";
import { STARTER } from "@/lib/model/starter";
import { ATTEMPTS, BIG_LINKS, LAST_NOTED, MODEL_ONLY, NEWER, THING, WHY_PRACTICE } from "@/lib/words";

// One parse per text for the status line, the diagram and its error (spec 074 FR-053, research R2); callers only read the model.
const cachedParse = createParseCache(parse);

// The diagram follows the text this long after the last key (spec 069 FR-012).
export const REDRAW_MS = 140;

/** A project not saved yet: the store creates it on its first key or change (research R7). */
export interface Draft {
  id?: undefined;
  name: string;
  text: string;
  project?: ProjectPart;
  practice?: undefined;
}

/** What the app must show about the last store result (data-model.md Notices). */
export type ProjectNotice =
  | { kind: "conflict"; parts: Part[]; mine: ProjectRecord }
  | { kind: "deleted"; held: ProjectRecord }
  | { kind: "storage" }
  | { kind: "practice" }
  | null;

/** Why a link was not opened (spec 084 FR-011, User Story 2.6). */
export type Refusal = "damaged" | "too-large" | "unsaved";

interface Tab {
  record: ProjectRecord | Draft;
  base: ProjectRecord | null;
  lastGood: string | null;
  /** The `.arch` text the drawing holds: the last one without an error (spec 091 FR-002). Null until a text from elsewhere is drawn. */
  goodArch: string | null;
  /** The same at the last save, where the next run's timeline entry starts. */
  savedArch: string | null;
  /** The text the last key was typed in; a run is about one text. */
  typedIn: Part;
  /** The last edit came from a control that is held, such as a slider. */
  held?: boolean;
  opened: Opened | null;
  /** The first error of the text while the diagram is behind it, with the parser's line (FR-031). */
  behind: string | null;
  shown: ArchDocument | null;
  history: History;
  notice: ProjectNotice;
  storageOk: boolean;
  readOnly: boolean;
  unreadable: "newer" | "damaged" | null;
  redoable: number;
  /** What the parser read in the text, after the pause (spec 074 FR-051). */
  status: Status;
  /** The last model that parsed in this project, for the completion names (spec 074 FR-030). */
  names: unknown;
  /** The text that model was read from (spec 078 FR-011). */
  namesText: string;
  /** The side the address asks for (spec 078 FR-035). */
  side: string | null;
  /** Where the Screens side is, as the address has it (spec 086 FR-004). */
  place: string;
  /** Which of eventline's checks run: read when the project opens, then the person's choice, which Back does not undo (spec 098). */
  profile: Profile;
  /** The part of the model that is shown, where it is not what the model opens on: from the address, then kept in it. */
  part?: Shown;
  /** The diagram and "Links", which the address keeps; the drawing has them from the view. */
  diagram: Diagram;
  links: boolean;
  /** The switch opened the side, so it goes to the chosen name; an address opens its own place (spec 091 FR-016). */
  switched: boolean;
  /** The text before each correction made since anything else changed the project (spec 086 FR-014). */
  fixed: string[];
  /** What the last Undo or Redo changed, until the Screens side has shown it. */
  stepped: "model" | "screens" | null;
  /** Counts the projects opened in this tab, so the editor starts afresh for each (spec 074 FR-030, FR-031). */
  serial: number;
  /** The link this draft came from, which stays the address until it is saved (spec 084 FR-008). */
  link: string | null;
  /** How the link asks to look at the project (spec 084 FR-005). */
  opensAt: Partial<LinkView>;
  refused: Refusal | null;
  /** An address opened this, so an unfinished practice attempt may wait behind it (spec 099). */
  linked: boolean;
  /** The refused link on a page that opens it. */
  biggerPage: string | null;
  /** What was on screen when it was last downloaded: leaving that loses nothing. */
  downloaded: ProjectRecord | Draft | null;
  /** The size of a text that is not read, drawn or put into the editor before the person says so (#401). */
  large: Large | null;
  /** This tab's version from before one of its own writes brought in a text of another tab whose event is still to come. */
  ahead: ProjectRecord | null;
}

/** The open project's saved state in words, the first that applies (spec 074 FR-017). */
export type SavedState =
  | "Not saved: changed in another tab"
  | "Not saved: deleted in another tab"
  | "Not saved: storage full or blocked"
  | "Draft"
  | "Saving"
  | "Saved";

/** A row of the projects menu (spec 074 FR-010, FR-012). */
export interface ProjectRow {
  id: string;
  name: string;
  updatedAt: number;
  open: boolean;
  /** A practice attempt: finished ones open read-only, running or paused ones belong to eventline's app. */
  practice: "finished" | "active" | null;
}

// The reason a menu action did not happen, for its message (spec 074 FR-014 to FR-016).
const REASONS: Record<string, string> = {
  storage: "browser storage is full or blocked",
  deleted: "it was deleted in another tab",
  conflict: "another tab changed it",
  practice: WHY_PRACTICE,
  newer: `${NEWER} saved it`,
  damaged: "its saved data is damaged",
};
const FIRST = `the open ${THING} could not be saved first`;
export const reasonOf = (r: Failure) => REASONS[r.reason] ?? r.reason;

/**
 * The saved state of a tab, in FR-017's order.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (once per render)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 9 measured with ESLint's complexity rule; target <= 10
 * - Branch Coverage: not measured by node --test; e2e projects-menu.spec.ts and store-results.spec.ts reach each state; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 15
 * - Caching: none
 */
function savedState(t: Tab): SavedState {
  if (t.notice?.kind === "conflict") return "Not saved: changed in another tab";
  if (t.notice?.kind === "deleted") return "Not saved: deleted in another tab";
  if (!t.storageOk) return "Not saved: storage full or blocked";
  if (!saved(t.record)) return "Draft";
  return typing(t) ? "Saving" : "Saved";
}

/** Where a record is as a practice attempt, or null for an ordinary one. */
const attemptIn = ({ practice }: { practice?: Practice }) => (!practice ? null : practice.status === "running" || practice.status === "paused" ? "active" : "finished");
/** What opens without an address: an attempt that ran when its page closed, else what was open last (spec 099, practice PR-007). */
function firstId(): string | null {
  const last = (ATTEMPTS && store.list().find((m) => m.practice?.status === "running")?.id) || (store.meta().last ?? lastNoted());
  return typeof last === "string" ? last : null;
}

const saved = (r: ProjectRecord | Draft): r is ProjectRecord => typeof r.id === "string";
const tokensOf = (r: ProjectRecord | Draft | null) => r?.project?.screens?.tokens;
// A text on screen is ahead of the saved one.
const typing = ({ record, base }: Tab) => record.text !== base?.text || record.project?.architecture?.text !== base?.project?.architecture?.text || tokensOf(record) !== tokensOf(base);
const archTextOf = (t: Tab) => (t.unreadable ? undefined : t.record.project?.architecture?.text);
const hasStep = (t: Tab, which: "undo" | "redo") => (which === "redo" ? t.redoable > 0 : t.history.size() > 0 || (saved(t.record) && typing(t)));
/** The text that a step of the undo list changed, which has to be seen. */
function steppedIn([from, to]: [ProjectRecord, ProjectRecord]): Tab["stepped"] {
  if (tokensOf(from) !== tokensOf(to)) return "screens";
  return from.text === to.text ? null : "model";
}
/** Why the drawing is behind the `.arch` text, with the line, or null. */
function archProblem({ opened }: Tab): string | null {
  const d = opened?.ok === false && opened.diagnostics.find((x) => x.severity === "error" && x.rule !== "model");
  if (!d) return null;
  return d.source?.line ? `line ${d.source.line}: ${d.message}` : d.message;
}

/** What another tab did to this tab's last save that only the person can settle: deleted it, or saved over it. */
function takenFrom(mine: ProjectRecord, heard: ProjectRecord | null): ProjectNotice {
  if (!store.get(mine.id)) return { kind: "deleted", held: mine };
  const parts = store.lost(mine, heard);
  return parts.length ? { kind: "conflict", parts, mine } : null;
}
/** The save that a storage event brings. */
function heardIn(e: StorageEvent): ProjectRecord | null {
  try {
    return JSON.parse(e.newValue!);
  } catch {
    return null;
  }
}
const textsOf = (r: ProjectRecord) => [r.text, r.project?.architecture?.text, tokensOf(r)];
const sameTexts = (a: ProjectRecord, b: ProjectRecord) => textsOf(a).every((text, i) => text === textsOf(b)[i]);
// A newer text is taken only with the event that brings it: until then an earlier one may still say that it was not built on this tab's.
const broughtBy = (heard: ProjectRecord | null, mine: ProjectRecord, stored: ProjectRecord | null): stored is ProjectRecord =>
  Boolean(heard && stored && textsOf(stored).every((text, i) => text === textsOf(heard)[i] || text === textsOf(mine)[i]));
/** The version whose texts this tab last read or wrote; a text of another tab that it has not heard of is not in it. */
const lastRead = (t: Tab) => t.ahead ?? t.base!;
/** After a clash nothing was undone, so the version to choose against the other tab's is the one on screen. */
const heldBy = (r: Failure, t: Tab, to: ProjectRecord) => (r.reason === "conflict" ? t.record : to);
/** What stands for a project during a visit; a draft has only its text. */
const keyOf = (r: ProjectRecord | Draft) => r.id ?? r.text;
const askedAbout = (r: ProjectRecord | Draft, anyway: Set<string>) => (anyway.has(keyOf(r)) ? null : tooLarge(r.text));
const DRAFT = "#draft";
/** The checks a project opens with: during an attempt only the language's, so that no hint helps (spec 099, practice). */
const startOf = (r: ProjectRecord | Draft): Profile => (attemptIn(r) === "active" ? "core" : START);
/** What the link, or else the address, says about how to look at this project; without either, the given look. */
function askedFor(record: ProjectRecord | Draft, { link, look = {} }: { link?: string; look?: Partial<LinkView> }): { side: string | null; place: string; look: Look & Partial<LinkView> } {
  const { view, side: asked } = readLinkView(link ?? window.location.hash);
  const side = sideIn(asked);
  const start = { profile: startOf(record), diagram: "eventmodel" as const, links: false };
  if (link) return { side, place: placeIn(link), look: { ...start, ...view } };
  if (address().id !== record.id) return { side: null, place: "", look: { ...start, ...look } };
  return { side, place: placeIn(window.location.hash), look: { ...start, ...view } };
}
// What is on screen is not in storage, and only the person can settle it.
const unsaved = (t: Tab | null) => ["conflict", "deleted", "storage"].includes(t?.notice?.kind ?? "");
// Nor has the person a file of it, so leaving it would lose it.
const unkept = (t: Tab | null) => unsaved(t) && t!.downloaded !== t!.record;
/** What the address keeps of how the project is looked at; not the box, which follows the caret. */
type Look = Pick<Tab, "profile" | "part" | "diagram" | "links">;
const lookOf = ({ profile, part, diagram, links }: Tab): Look => ({ profile, part, diagram, links });
/** The address of what is on screen. */
function addressOf(t: Tab): string {
  if (saved(t.record)) return writeAddress(t.record.id, t.side, t.place, lookOf(t), startOf(t.record));
  if (t.link) return t.link;
  // A draft of this page's own has no address but its look, which only the first draft reads again.
  const look = writeLinkView(lookOf(t), null);
  return window.location.pathname + window.location.search + (look && `${DRAFT}${look}`);
}
const showAddress = (t: Tab) => window.history.replaceState(null, "", addressOf(t));
/** Puts a newer state of the open project on screen; when its attempt starts or ends, the checks follow unless the person chose others. */
function take(t: Tab, record: ProjectRecord) {
  const [was, now] = [startOf(t.record), startOf(record)];
  t.record = record;
  t.readOnly = attemptIn(record) === "finished";
  if (was === now) return;
  if (t.profile === was) t.profile = now;
  showAddress(t);
}
/** The part another tab changed; a text or a tokens file clears the undo list here, and moved boxes do not. */
function changedIn(before: ProjectRecord, stored: ProjectRecord): Part {
  const [a, b] = [before.project, stored.project];
  if (stored.text !== before.text) return "model";
  if (a?.architecture?.text !== b?.architecture?.text) return "architecture";
  return a?.screens?.tokens !== b?.screens?.tokens ? "screens" : "positions";
}
const architectureOn = (r: ProjectRecord | Draft) => r.project?.architecture?.on === true;
const emptyDraft = (): Draft => ({ name: modelName(""), text: "" });
// A browser with nothing saved starts from eventline's small model (spec 078 FR-018).
const firstDraft = (): Draft => (store.list().length ? emptyDraft() : { name: modelName(STARTER), text: STARTER });
// An app that shows the model alone takes no side from an address, and so writes none (spec 099 FR-004).
const sideIn = (side: string | null) => (MODEL_ONLY ? null : side);
const address = () => {
  const { id, side } = readAddress(window.location.hash);
  return { id, side: sideIn(side) };
};
const ownLink = (link?: string) => (link && MODEL_ONLY ? withSide(link, null) : (link ?? null));
/** What another app noted as the model it had open last, for a browser that never opened this one (spec 099 FR-011). */
function lastNoted(): unknown {
  try {
    return LAST_NOTED && JSON.parse(localStorage.getItem(LAST_NOTED) ?? "null")?.lastOpenedId;
  } catch {
    return null; // Blocked or damaged: as if there was no note.
  }
}
// The link again on a page that opens one of any size (spec 099 FR-012).
const biggerPage = (hash: string, refused: unknown) => (BIG_LINKS && refused === "too-large" && hash.startsWith("#play=") ? BIG_LINKS + hash : null);
const hashId = () => address().id;

/**
 * One tab's project: the record on screen, the base every write starts from, the diagram and the one undo list,
 * all through productline's store (spec 071 FR-020 to FR-044, data-model.md Tab state).
 * State lives in a ref, because the store's history calls back into it from timers; `sync` renders it.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (runs on every key and every Architecture change)
 * - Complexity: O(T) per redraw where T = model text length (the parse), once per 140 ms pause
 * - Cyclomatic Complexity (CC): each inner function on its own, at most 17 (the storage listener, which this spec leaves as it was), measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e-productline covers each path; target >= 80%
 * - CRAP Score: not measured; threshold <= 15
 * - Caching: the view and metrics of the shown document are memoised on it
 */
export type ProjectTab = ReturnType<typeof useProject>;

export function useProject() {
  const engine = useEngine();
  const [, render] = useReducer((n: number) => n + 1, 0);
  const tab = useRef<Tab | null>(null);
  const redrawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serial = useRef(0);
  // The editor takes focus when it next appears (spec 074 FR-013, FR-016).
  const focus = useRef(false);
  const sync = render;
  // The tokens editor while it is open: `sure` asks before a text in it that is not applied is lost, and `drop` lets that text go.
  const waits = useRef<{ sure: () => boolean; drop: () => void } | null>(null);
  const sure = useCallback(() => waits.current?.sure() ?? true, []);
  // What the person opened although it is large, since the page loaded.
  const anyway = useRef(new Set<string>());
  /** Whether to ask after a change that is not typed: one from a text of a usual size to a large one. */
  const askedAfter = (from: ProjectRecord | Draft, to: ProjectRecord | Draft) => {
    const large = askedAbout(to, anyway.current);
    return large && tooLarge(from.text) ? tab.current!.large : large;
  };
  // The last thing that did not happen because nothing can be saved; a new one each time, so that every press is answered.
  const [stopped, setStopped] = useState<{ what: string; why: string } | null>(null);

  const fail = useCallback((r: Failure, held: ProjectRecord | Draft) => {
    const t = tab.current!;
    if (r.reason === "conflict") t.notice = { kind: "conflict", parts: r.parts, mine: held as ProjectRecord };
    else if (r.reason === "deleted") t.notice = { kind: "deleted", held: held as ProjectRecord };
    else if (r.reason === "storage") {
      t.storageOk = false;
      t.notice = { kind: "storage" };
    } else if (r.reason === "practice") t.readOnly = true;
    else t.unreadable = r.reason;
  }, []);

  // Draws the record on screen now: the text when it draws, else the last good text (research R5).
  const redraw = useCallback(() => {
    const t = tab.current!;
    if (redrawTimer.current) clearTimeout(redrawTimer.current);
    redrawTimer.current = null;
    t.behind = null;
    // Not empty, so that the menu's actions stay on.
    if (t.large) return void (t.status = { kind: "ok", message: "" });
    t.status = statusOf(t.record.text, cachedParse);
    if (t.status.model) {
      t.names = t.status.model;
      t.namesText = t.record.text;
    }
    if (!architectureOn(t.record) || t.unreadable) {
      t.opened = null;
      return;
    }
    const r = t.record;
    const project = { ...r.project!, drawn: t.lastGood ?? undefined };
    const drawFrom = (text: string) =>
      openArchitecture({ ...(r as ProjectRecord), project: { ...project, architecture: { ...project.architecture!, text } } }, { parse: cachedParse });
    const typed = project.architecture!.text;
    let o = drawFrom(typed);
    t.opened = o;
    if (o?.ok) t.goodArch = typed;
    else {
      // An error in the .arch text: its last good version stays, with the model and the positions of now.
      t.goodArch ??= withoutErrors({ ...(r as ProjectRecord), project }, { parse: cachedParse });
      o = drawFrom(t.goodArch);
    }
    if (o?.ok) {
      t.shown = o.doc;
      if (o.from === "text") t.lastGood = r.text;
    }
    // Parsed again only when the text did not draw, once per pause, never per render.
    if (o && o.from !== "text") {
      const now = translate(r.text, cachedParse);
      t.behind = now.ok ? null : now.message;
    }
  }, []);

  // A write that worked: its record is on screen and is the base, and the diagram reopens from it (research R7).
  // `written` is what this tab wrote: the record has another text than that when it brought in one from another tab.
  const adopt = useCallback(
    (record: ProjectRecord, written = record) => {
      const t = tab.current!;
      if (!sameTexts(record, written)) t.ahead ??= written;
      take(t, record);
      t.base = record;
      t.storageOk = true;
      if (t.notice?.kind === "storage") t.notice = null;
      redraw();
      t.savedArch = t.goodArch;
    },
    [redraw],
  );

  const newHistory = useCallback(() => {
    const burst = writeBurst(store, storeDeps, () => [tab.current!.savedArch ?? undefined, tab.current!.goodArch ?? undefined]);
    return createHistory({
      schedule,
      onEnd: (step) => {
        // The last key may not be drawn yet, and the entry is about what is drawn.
        if (redrawTimer.current) redraw();
        const r: WriteResult = burst(step);
        if (r.ok) adopt(r.record, step.after);
        else fail(r, step.after);
        // A timer ends most bursts; an action that flushes renders after it anyway.
        queueMicrotask(sync);
        return r;
      },
    });
  }, [adopt, fail, redraw, sync]);

  const show = useCallback(
    (record: ProjectRecord | Draft, opts: { readOnly?: boolean; unreadable?: "newer" | "damaged" | null; link?: string; look?: Partial<LinkView> } = {}) => {
      const t = tab.current;
      if (t?.history) t.history.flush();
      const asked = askedFor(record, opts);
      tab.current = {
        record,
        base: saved(record) ? record : null,
        lastGood: record.project?.drawn ?? record.text,
        goodArch: null,
        savedArch: null,
        typedIn: "model",
        opened: null,
        behind: null,
        shown: null,
        history: newHistory(),
        notice: t?.notice?.kind === "practice" ? t.notice : null,
        storageOk: t?.storageOk ?? true,
        readOnly: opts.readOnly ?? false,
        unreadable: opts.unreadable ?? null,
        redoable: 0,
        status: { kind: "empty", message: "" },
        names: null,
        namesText: "",
        side: asked.side,
        place: asked.place,
        profile: asked.look.profile,
        part: asked.look.part,
        diagram: asked.look.diagram,
        links: asked.look.links,
        switched: false,
        fixed: [],
        stepped: null,
        serial: ++serial.current,
        link: saved(record) ? null : ownLink(opts.link),
        opensAt: asked.look,
        refused: null,
        linked: false,
        biggerPage: null,
        downloaded: null,
        large: askedAbout(record, anyway.current),
        ahead: null,
      };
      if (saved(record)) store.setMeta({ last: record.id });
      showAddress(tab.current);
      redraw();
      tab.current.savedArch = tab.current.goodArch;
    },
    [newHistory, redraw],
  );

  /** Opens a large project after all; it is asked about again on the next visit. */
  const openLarge = useCallback(() => {
    const t = tab.current!;
    anyway.current.add(keyOf(t.record));
    t.large = null;
    focus.current = true;
    redraw();
    t.savedArch = t.goodArch;
    sync();
  }, [redraw, sync]);

  // FR-020: the project #project= names, else the last one opened here, else a new one.
  const open = useCallback(
    (id: string | null, fromHash: boolean, link?: string) => {
      const r = id ? store.open(id) : null;
      if (r?.ok) {
        show(r.record, { readOnly: r.readOnly, unreadable: r.project && !r.project.ok ? r.project.reason : null, link });
        return true;
      }
      if (fromHash && id) {
        show(emptyDraft());
        tab.current!.notice = { kind: "practice" };
        return true;
      }
      return false;
    },
    [show],
  );

  // A share link opens as a draft, or as the saved project that is the same (spec 084 FR-006 to FR-011); `false` when it is none.
  const openLink = useCallback(
    (hash: string): boolean | Refusal => {
      const link = readLink(hash, { parse: cachedParse });
      if (link.kind === "none") return false;
      if (link.kind === "invalid") return link.reason === "too-large" ? "too-large" : "damaged";
      if (link.kind === "project") return open(link.id, true, hash);
      show(store.findSame(link.record) ?? link.record, { link: hash });
      return true;
    },
    [open, show],
  );

  if (!tab.current) {
    const { hash } = window.location;
    const opened = open(hashId(), true) || openLink(hash);
    if (opened === true) tab.current!.linked = true;
    else {
      if (!open(firstId(), false)) show(firstDraft(), { look: headOf(window.location.hash) === DRAFT ? readLinkView(window.location.hash).view : {} });
      tab.current!.refused = opened || null;
      tab.current!.biggerPage = biggerPage(hash, opened);
    }
  }

  // Every action that ends a burst flushes it first and stops on a failed write (research R7).
  const flushFirst = useCallback(() => {
    const t = tab.current!;
    const held = t.record;
    const r = t.history.flush();
    if (r && !r.ok) {
      fail(r, held);
      return false;
    }
    return true;
  }, [fail]);

  // Before another project takes the place of this one: false, with a message, when what is on screen would be lost.
  const mayLeave = useCallback(
    (what: string) => {
      const may = flushFirst() && !unkept(tab.current);
      if (!may) setStopped({ what, why: "what is on screen is not saved, and it would be lost" });
      return may;
    },
    [flushFirst],
  );

  /** Changes the practice of attempt `id` from what is stored; `flush` saves what is typed first (spec 099, practice PR-004, PR-006). */
  const practise = useCallback(
    (id: string, change: (practice: Practice) => Practice | null, flush = false): WriteResult => {
      const isOpen = tab.current!.record.id === id;
      const r: WriteResult = isOpen && flush && !flushFirst() ? { ok: false, reason: "storage" } : store.practise(id, change);
      const t = tab.current!;
      if (r.ok && isOpen) {
        const { practice } = r.record;
        // The text on screen may be ahead of the stored one.
        take(t, { ...(t.record as ProjectRecord), practice });
        t.base = { ...t.base!, practice };
        if (!practice) focus.current = true;
      }
      sync();
      return r;
    },
    [flushFirst, sync],
  );
  // A new project is saved on its first change, before any burst starts (research R7).
  const ensureSaved = useCallback((): ProjectRecord | null => {
    const t = tab.current!;
    if (saved(t.record)) return t.record;
    const d = t.record;
    const r = store.create({ name: d.name, text: d.text, project: d.project });
    if (!r.ok) {
      fail(r, d);
      return null;
    }
    t.record = r.record;
    t.base = r.record;
    t.storageOk = true;
    t.link = null;
    store.setMeta({ last: r.record.id });
    showAddress(t);
    return r.record;
  }, [fail]);

  const edit = useCallback(
    (part: Part, make: <R extends ProjectRecord | Draft>(before: R) => R, held = false) => {
      const t = tab.current!;
      if (t.readOnly) return;
      performance.mark("pl:key");
      if (t.typedIn !== part || (held && !t.held)) flushFirst();
      t.typedIn = part;
      t.held = held;
      const next = make(t.record);
      const record = ensureSaved();
      if (!record) {
        t.record = next;
      } else {
        const after = make(record);
        // After a failed save the step starts from what is stored, so the text that was not saved is saved with this one.
        t.history.edit(t.storageOk ? record : (t.base ?? record), after, held);
        t.record = after;
        t.redoable = 0;
        t.fixed = [];
      }
      if (redrawTimer.current) clearTimeout(redrawTimer.current);
      redrawTimer.current = setTimeout(() => {
        redraw();
        sync();
      }, REDRAW_MS);
      sync();
    },
    [ensureSaved, flushFirst, redraw, sync],
  );
  const type = useCallback(
    (text: string) => edit("model", (r) => ({ ...r, text, name: r.name === modelName(r.text) ? modelName(text) : r.name })),
    [edit],
  );
  const typeArch = useCallback(
    (text: string) => {
      if (tab.current!.unreadable) return;
      edit("architecture", (r) => ({ ...r, project: { ...r.project!, architecture: { ...r.project!.architecture!, text } } }));
    },
    [edit],
  );
  /** Draws the last key and ends the run, before the control that is pressed next reads the document. */
  const leaveArch = useCallback(() => {
    if (redrawTimer.current) redraw();
    flushFirst();
    sync();
  }, [flushFirst, redraw, sync]);

  /** Says what did not happen when storage takes nothing; the other reasons have a notice that asks for a choice. */
  const stop = useCallback((what?: string) => {
    if (what && tab.current!.notice?.kind === "storage") setStopped({ what, why: REASONS.storage });
    sync();
  }, [sync]);

  // A step of its own: flush, write from the base, record the step only when the write worked.
  // `what` is the message's when storage takes nothing.
  const change = useCallback(
    (make: (current: ProjectRecord) => ProjectRecord, what?: string) => {
      const t = tab.current!;
      if (t.readOnly) return void sync();
      const current = flushFirst() ? ensureSaved() : null;
      if (!current) return void stop(what);
      const after = make(tab.current!.record as ProjectRecord);
      const r = store.write(t.base ?? current, after);
      if (r.ok) {
        t.history.change(tab.current!.record as ProjectRecord, after);
        t.redoable = 0;
        t.fixed = [];
        adopt(r.record, after);
        stop();
      } else {
        fail(r, after);
        stop(what);
      }
      return r;
    },
    [flushFirst, ensureSaved, adopt, fail, stop, sync],
  );

  /** Another text for the model: a step of its own, whatever was typed just before it. A name that follows the text goes on following it. */
  const replaceText = useCallback(
    (text: string, what: string) => change((c) => ({ ...c, text, name: c.name === modelName(c.text) ? modelName(text) : c.name }), what)?.ok === true,
    [change],
  );
  // A correction from the Screens side (spec 086 FR-013).
  const correct = useCallback(
    (text: string) => {
      const { fixed, record } = tab.current!;
      if (replaceText(text, "The correction was not made")) tab.current!.fixed = [...fixed, record.text];
      return tab.current!.record.text === text;
    },
    [replaceText],
  );
  /** The answer of an AI, once the person takes it (spec 100). */
  const takeAnswer = useCallback(
    (text: string) => {
      const t = tab.current!;
      const was = t.large;
      t.large = askedAfter(t.record, { ...t.record, text });
      const taken = replaceText(text, "The answer was not taken");
      if (!taken) t.large = was;
      if (t.large) focus.current = true;
      sync();
      return taken;
    },
    [replaceText, sync],
  );

  // Shows a side of the open project, one press of Back from the side before it (spec 078 FR-035, FR-036).
  const showSide = useCallback(
    (side: Side) => {
      if (tab.current!.side !== side && !sure()) return;
      flushFirst();
      const t = tab.current!;
      if ((saved(t.record) || t.link) && t.side !== side) {
        t.side = side;
        t.switched = true;
        t.link &&= withSide(t.link, side) + placeAfter(side, t.place);
        window.history.pushState(null, "", addressOf(t));
      }
      sync();
    },
    [flushFirst, sure, sync],
  );

  // Another screen, state, level or size is the same stop for Back, as in frontline's app.
  const setPlace = useCallback(
    (place: string) => {
      const t = tab.current!;
      t.place = place;
      t.link &&= withSide(t.link, "screens") + placeAfter("screens", place);
      showAddress(t);
      sync();
    },
    [sync],
  );

  // Chooses which checks run, or says which part, diagram or links are shown: no new stop for Back.
  const setLook = useCallback(
    (look: Partial<Look>) => {
      const t = tab.current!;
      if ((Object.keys(look) as (keyof Look)[]).every((k) => t[k] === look[k])) return;
      // The box that a link names is in the diagram it names.
      const left = look.diagram && look.diagram !== t.diagram && { selected: null };
      Object.assign(t, look);
      t.link &&= withSide(t.link, t.side, { ...lookOf(t), ...left }) + placeAfter(t.side, t.place);
      showAddress(t);
      sync();
    },
    [sync],
  );

  const addArchitecture = useCallback(() => {
    if (!sure() || !change((r) => turnOn(r), "The Architecture side was not added")?.ok) return;
    waits.current?.drop();
    showSide("architecture");
  }, [change, showSide, sure]);
  // Hiding a side says whether it happened.
  const hideArchitecture = useCallback(() => change((r) => hide(r), "The Architecture side was not hidden")?.ok === true, [change]);
  const addScreens = useCallback(() => {
    if (change(addScreensTo, "The Screens side was not added")?.ok) showSide("screens");
  }, [change, showSide]);
  const hideScreens = useCallback(() => sure() && change(hideScreensOf, "The Screens side was not hidden")?.ok === true, [change, sure]);
  /** The Screens side's tokens file, or null for none; false when it could not be saved, which a message says. */
  const setTokens = useCallback((tokens: string | null) => change((r) => setTokensOf(r, tokens), "The tokens file was not changed")?.ok === true, [change]);
  /** The same file while it is typed: a part of the run, as in the texts. */
  const typeTokens = useCallback((tokens: string | null, held?: boolean) => edit("screens", (r) => setTokensOf(r as ProjectRecord, tokens) as typeof r, held), [edit]);

  // An Architecture change from the workspace, mapped onto the project (research R6, data-model.md).
  const commit = useCallback(
    (next: ArchDocument) => {
      const from = tab.current!.shown;
      change((current) => {
        const { arch, positions, history } = JSON.parse(encodeDocument(next));
        const known = new Set((from?.history ?? []).map((e: { id: string }) => e.id));
        const a = current.project!.architecture!;
        const timeline = [...(a.timeline ?? []), ...history.filter((e: { id: string }) => !known.has(e.id))];
        // A moved part leaves the text as it was typed, which may have an error the drawing does not.
        const text = arch === from?.arch ? a.text : arch;
        return { ...current, project: { ...current.project!, architecture: { ...a, text, positions, timeline } } };
      }, "The change was not made");
    },
    [change],
  );

  /** Shows what an Undo or Redo changed: the side of the tokens file here, and the text on that side by the side itself. */
  const reveal = useCallback(
    (pair: [ProjectRecord, ProjectRecord]) => {
      const t = tab.current!;
      waits.current?.drop();
      t.stepped = steppedIn(pair);
      if (t.stepped === "screens" && screensOn(t.record)) showSide("screens");
    },
    [showSide],
  );
  const step = useCallback(
    (which: "undo" | "redo") => {
      const t = tab.current!;
      if (t.readOnly) return sync();
      if (hasStep(t, which) && !sure()) return;
      const what = which === "undo" ? "Nothing was undone" : "Nothing was redone";
      // A text that could not be saved is the last step, so it is tried again before an older one is taken back.
      if (t.notice?.kind === "storage" && saved(t.record) && t.base && typing(t)) t.history.edit(t.base, t.record);
      if (!flushFirst()) return stop(what);
      const pair = which === "undo" ? t.history.undo() : t.history.redo();
      if (!pair) return sync();
      const r = store.apply(pair[0], pair[1], lastRead(t));
      if (!r.ok) {
        // The step goes back in the list, for when there is room again.
        if (which === "undo") t.history.redo();
        else t.history.undo();
        fail(r, heldBy(r, t, pair[1]));
        return stop(what);
      }
      t.redoable += which === "undo" ? 1 : -1;
      t.fixed = which === "undo" ? t.fixed.slice(0, -1) : [];
      t.goodArch = null;
      t.large = askedAfter(pair[0], r.record);
      adopt(r.record, pair[1]);
      reveal(pair);
      sync();
    },
    [flushFirst, adopt, fail, reveal, stop, sure, sync],
  );
  const undo = useCallback(() => step("undo"), [step]);
  const redo = useCallback(() => step("redo"), [step]);

  const flush = useCallback(() => {
    flushFirst();
    sync();
  }, [flushFirst, sync]);

  /** Opens a saved project; false when what is on screen must stay. */
  const pick = useCallback(
    (id: string): boolean => {
      if (!sure()) return false;
      const may = mayLeave(`The ${THING} was not opened`);
      if (may) {
        focus.current = true;
        if (!open(id, true)) show(emptyDraft());
      }
      sync();
      return may;
    },
    [mayLeave, open, show, sure, sync],
  );
  const newProject = useCallback(() => {
    if (!sure()) return;
    if (!mayLeave(`No new ${THING} was started`)) return sync();
    focus.current = true;
    show(emptyDraft());
    sync();
  }, [mayLeave, show, sure, sync]);

  /**
   * The projects menu's actions on any listed project (spec 074 FR-014 to FR-016); each returns why it did not happen.
   *
   * # Performance & Risk Budget
   * - Tier: P2 (one click)
   * - Complexity: O(P) where P = saved projects, the store's index
   * - Cyclomatic Complexity (CC): rename 6, duplicate 5, remove 6, the restore it returns 5, measured with ESLint's complexity rule; target <= 10
   * - Branch Coverage: not measured by node --test; e2e projects-menu.spec.ts reaches each branch; target >= 70%
   * - CRAP Score: at most 6.0 at full coverage; threshold <= 15
   * - Caching: none
   */
  const isOpen = (id: string) => saved(tab.current!.record) && tab.current!.record.id === id;
  const rename = useCallback(
    (id: string, name: string): string | null => {
      if (isOpen(id) && !tab.current!.readOnly) {
        const r = change((current) => ({ ...current, name }));
        return !r ? FIRST : r.ok ? null : reasonOf(r);
      }
      const m = store.get(id);
      const r: WriteResult = m ? store.write(m, { ...m, name }) : { ok: false, reason: "deleted" };
      if (r.ok && isOpen(id)) adopt(r.record);
      sync();
      return r.ok ? null : reasonOf(r);
    },
    [adopt, change, sync],
  );
  const duplicate = useCallback(
    (id: string): string | null => {
      const r = isOpen(id) && !flushFirst() ? null : store.duplicate(id);
      sync();
      if (!r) return FIRST;
      return r.ok ? null : reasonOf(r);
    },
    [flushFirst, sync],
  );
  const remove = useCallback(
    (id: string): { error: string } | { restore: () => string | null } => {
      const r = flushFirst() ? store.remove(id) : null;
      if (!r || !r.ok) {
        sync();
        return { error: r ? reasonOf(r) : FIRST };
      }
      const wasOpen = isOpen(id);
      if (wasOpen) {
        focus.current = true;
        show(emptyDraft());
      }
      sync();
      return {
        restore: () => {
          const back = r.restore();
          const t = tab.current!;
          if (!back.ok) {
            sync();
            return reasonOf(back);
          }
          // Reopened only while the empty project that replaced it is untouched.
          if (wasOpen && !saved(t.record) && t.record.text === "") {
            focus.current = true;
            show(back.record);
          }
          sync();
          return null;
        },
      };
    },
    [flushFirst, show, sync],
  );
  /** The parts of a saved project that this app does not show, by name (spec 099 FR-008). */
  const unseenParts = (id: string) => {
    const { architecture, screens } = (MODEL_ONLY && store.get(id)?.project) || {};
    return [...(architecture ? ["Architecture"] : []), ...(screens ? ["Screens"] : [])];
  };
  const tookFocus = useCallback(() => {
    focus.current = false;
  }, []);

  /** What the last Undo or Redo changed, once, for the side that shows it. */
  const takeStep = useCallback(() => {
    const { stepped } = tab.current!;
    tab.current!.stepped = null;
    return stepped;
  }, []);

  // The notices' choices (FR-044).
  const keepMine = useCallback(() => {
    const t = tab.current!;
    if (t.notice?.kind !== "conflict") return;
    const r = store.keepMine(t.notice.mine);
    t.notice = null;
    t.ahead = null;
    if (r.ok) adopt(r.record);
    else fail(r, t.record);
    sync();
  }, [adopt, fail, sync]);
  const loadTheirs = useCallback(() => {
    const t = tab.current!;
    if (!saved(t.record)) return;
    const r = store.loadTheirs(t.record.id);
    t.notice = null;
    t.ahead = null;
    if (r.ok) {
      t.history.external(r.record, ["model"]);
      t.redoable = 0;
      t.fixed = [];
      t.lastGood = r.record.project?.drawn ?? r.record.text;
      t.goodArch = null;
      adopt(r.record);
    } else fail(r, t.record);
    sync();
  }, [adopt, fail, sync]);
  const saveAsNew = useCallback(() => {
    if (!sure()) return;
    const t = tab.current!;
    const held = t.notice?.kind === "deleted" ? t.notice.held : t.record;
    const r = store.create({ name: held.name, text: held.text, project: held.project });
    if (r.ok) show(r.record);
    else fail(r, held);
    sync();
  }, [show, fail, sure, sync]);
  /** The stored project as a file, with the part that cannot be read in it. */
  const downloadUnreadable = useCallback(() => {
    const { record } = tab.current!;
    const raw = saved(record) ? store.raw(record.id) : null;
    if (raw !== null) return saveFile(`${fileBase(record.name)}.saved.json`, raw, "application/json");
    fail({ ok: false, reason: "deleted" }, record);
    sync();
  }, [fail, sync]);
  const discardUnreadable = useCallback(() => {
    const t = tab.current!;
    if (!saved(t.record)) return;
    const r = store.discardProject(t.record.id);
    if (r.ok) show(r.record);
    else fail(r, t.record);
    sync();
  }, [show, fail, sync]);
  const dismiss = useCallback(() => {
    tab.current!.notice = null;
    sync();
  }, [sync]);
  const dismissRefused = useCallback(() => {
    tab.current!.refused = null;
    sync();
  }, [sync]);

  /** Saves a draft as it is (spec 084 User Story 2.2); whether that worked. */
  const save = useCallback(() => {
    const record = ensureSaved();
    sync();
    return !!record;
  }, [ensureSaved, sync]);
  /** What is on screen now, the last key included, saved or not; `readable` leaves out an Architecture that cannot be read (spec 084 FR-001, FR-021), and whatever the app does not show (spec 099 FR-007). */
  const onScreen = useCallback(() => {
    flushFirst();
    sync();
    const { record, unreadable } = tab.current!;
    return { record, readable: unreadable || MODEL_ONLY ? { ...record, project: undefined } : record };
  }, [flushFirst, sync]);
  const share = useCallback((view: string) => shareLink(onScreen().readable, { parse: cachedParse, view }), [onScreen]);

  /** Saves each as a new project and shows the last; whether each was kept, or null when what is on screen must stay (spec 084 FR-024, FR-025). */
  const addProjects = useCallback(
    (all: Shared[]) => {
      const ready = flushFirst() && !unkept(tab.current);
      const made = ready ? all.map((r) => store.create(r)) : null;
      const last = made?.filter((r) => r.ok).at(-1);
      if (last) {
        focus.current = true;
        show(last.record);
      }
      sync();
      return made && made.map((r) => r.ok);
    },
    [flushFirst, show, sync],
  );
  /** Brings archline's design in through `bring` and shows its Architecture; null when what is on screen must stay (spec 069 User Story 3). */
  const bringIn = useCallback(
    (bring: (from: ProjectStore) => BroughtIn) => {
      const r = flushFirst() && !unkept(tab.current) ? bring(store) : null;
      if (r?.ok) {
        waits.current?.drop();
        const t = tab.current!;
        if (t.record.id === r.record.id) {
          // Added to the project on screen: one more step of its undo list.
          t.history.change(t.record as ProjectRecord, r.record);
          t.redoable = 0;
          t.fixed = [];
          t.goodArch = null;
          adopt(r.record);
        } else show(r.record);
        showSide("architecture");
      }
      sync();
      return r;
    },
    [flushFirst, adopt, show, showSide, sync],
  );
  /** Every saved project, and what is on screen where it is not saved (spec 084 User Story 4.4). */
  const everyProject = useCallback((): Pick<ProjectRecord, "name" | "text" | "project" | "practice">[] => {
    const { record } = onScreen();
    const all = store.records();
    const t = tab.current!;
    if (t.storageOk && !unsaved(t)) return all;
    // Another tab's version stays beside this one.
    const both = t.notice?.kind === "conflict";
    return [...all.filter((r) => both || r.id !== record.id), record];
  }, [onScreen]);
  /** The person has a file with what was on screen. */
  const downloaded = useCallback((record: ProjectRecord | Draft) => {
    tab.current!.downloaded = record;
  }, []);
  const exported = useCallback(() => {
    store.setMeta({ exportedAt: Date.now() });
    downloaded(tab.current!.record);
    sync();
  }, [downloaded, sync]);

  // Another tab saved: end this tab's burst, then take the stored record and redraw at once (research R7, FR-043).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      const t = tab.current!;
      if (e.key === INDEX_KEY || e.key === null) return sync();
      if (!saved(t.record) || e.key !== MODEL_KEY + t.record.id) return sync();
      const before = t.record;
      const r = t.history.flush();
      if (r && !r.ok) {
        fail(r, before);
        return sync();
      }
      const heard = heardIn(e);
      const taken = (t.ahead && takenFrom(t.ahead, heard)) ?? takenFrom(before, heard);
      if (taken) t.notice = taken;
      const stored = store.get(before.id);
      if (t.notice?.kind === "conflict" || !broughtBy(heard, before, stored)) return sync();
      const parts = [changedIn(t.ahead ?? before, stored)];
      t.ahead = null;
      t.history.external(stored, parts);
      if (parts[0] !== "positions") [t.redoable, t.fixed] = [0, []];
      t.lastGood = stored.project?.drawn ?? stored.text;
      t.goodArch = null;
      adopt(stored);
      sync();
    };
    const onHide = () => tab.current?.history.flush();
    // Closing or reloading on a text that is not saved asks first, as long as the person has not chosen.
    const onLeave = (e: BeforeUnloadEvent) => {
      onHide();
      if (unkept(tab.current)) e.preventDefault();
    };
    const onLink = (hash: string) => {
      const t = tab.current!;
      if (t.link && headOf(hash) === headOf(t.link)) {
        // Back or Forward between the sides of a draft from a link.
        t.switched = false;
        t.side = sideIn(readLinkView(hash).side);
        t.place = placeIn(hash);
        t.link = withSide(hash, t.side, lookOf(t)) + placeAfter(t.side, t.place);
        return showAddress(t);
      }
      const isLink = readLink(hash, { parse: cachedParse }).kind !== "none";
      // A link to a part of the page, such as "Skip to the diagram", must not take the project's own address away.
      if (!isLink) return showAddress(t);
      if (!sure()) return showAddress(t);
      const refused = !flushFirst() || unkept(t) ? "unsaved" : openLink(hash);
      if (typeof refused !== "string") {
        tab.current!.linked = true;
        return;
      }
      t.refused = refused;
      t.biggerPage = biggerPage(hash, refused);
      showAddress(t);
    };
    // A #project= or a share link typed or followed in this tab opens (FR-020, spec 084 FR-006); the app's own address writes fire no event.
    const onHash = () => {
      const { id, side } = address();
      const t = tab.current!;
      if (id && (id !== t.record.id || side !== t.side) && !sure()) return showAddress(t);
      if (!id) onLink(window.location.hash);
      else if (t.record.id === id) {
        t.side = side;
        t.switched = false;
        t.place = placeIn(window.location.hash);
        // The stop was written before the last choice of checks or context.
        showAddress(t);
        flushFirst();
      } else if (!flushFirst() || unkept(t)) {
        t.refused = "unsaved";
        showAddress(t);
      } else {
        if (!open(id, true)) show(emptyDraft());
        tab.current!.linked = true;
      }
      sync();
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onLeave);
      window.removeEventListener("hashchange", onHash);
    };
  }, [adopt, fail, sync, flushFirst, open, openLink, show, sure]);

  useEffect(() => () => {
    if (redrawTimer.current) clearTimeout(redrawTimer.current);
  }, []);

  const t = tab.current!;
  // The baseline while nothing has drawn, made once, so the view is not recomputed on every render.
  const baseline = useMemo(() => engine.initialState(), [engine]);
  const doc = t.shown ?? baseline;
  const view = useMemo(() => projectView(doc), [doc]);
  const stats = useMemo(() => metrics(doc, view), [doc, view]);
  const current = saved(t.record) ? t.record.id : null;
  const projects: ProjectRow[] = store.list().map((m: Summary) => ({
    id: m.id,
    name: m.name,
    updatedAt: m.updatedAt,
    open: m.id === current,
    practice: attemptIn(m),
  }));

  return {
    record: t.record,
    saved: saved(t.record),
    on: architectureOn(t.record) && !t.unreadable,
    screens: screensOn(t.record) && !t.unreadable,
    opened: t.opened,
    behind: t.behind,
    shown: t.shown,
    notice: t.notice,
    storageOk: t.storageOk,
    readOnly: t.readOnly,
    unreadable: t.unreadable,
    projects,
    savedState: savedState(t),
    status: t.status,
    names: t.names,
    namesText: t.namesText,
    side: t.side,
    switched: t.switched,
    showSide,
    place: t.place,
    setPlace,
    profile: t.profile,
    part: t.part,
    setLook,
    /** The page's one parse per text (spec 086 FR-015). */
    parse: cachedParse,
    fixed: t.fixed,
    correct,
    takeAnswer,
    large: t.large,
    openLarge,
    serial: t.serial,
    fromLink: !!t.link,
    opensAt: t.opensAt,
    unseenParts,
    refused: t.refused,
    waiting: t.linked ? projects.find((x) => x.practice === "active" && x.id !== t.record.id) : undefined,
    practise,
    biggerPage: t.biggerPage,
    dismissRefused,
    save,
    share,
    onScreen,
    addProjects,
    archlineOffer: () => archlineOffer(store)?.name ?? null,
    bringIn,
    everyProject,
    downloaded,
    stopped,
    exported,
    exportedAt: store.meta().exportedAt,
    focus: focus.current,
    tookFocus,
    rename,
    duplicate,
    remove,
    // A burst under way is a step too: undo ends it first.
    canUndo: !t.readOnly && hasStep(t, "undo"),
    canRedo: t.redoable > 0,
    doc,
    view,
    stats,
    type,
    archText: archTextOf(t) ?? doc.arch,
    archProblem: archProblem(t),
    typeArch,
    leaveArch,
    flush,
    commit,
    undo,
    redo,
    addArchitecture,
    hideArchitecture,
    addScreens,
    hideScreens,
    setTokens,
    typeTokens,
    waits,
    sure,
    takeStep,
    pick,
    newProject,
    keepMine,
    loadTheirs,
    saveAsNew,
    downloadUnreadable,
    discardUnreadable,
    dismiss,
  };
}
