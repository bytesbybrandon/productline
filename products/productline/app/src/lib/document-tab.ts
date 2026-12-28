// One tab's document, its undo list and what it knows of the browser's copy (archline spec 014).
// The decisions are eventline's site/app/session.js, for one document without a list of models to save the other version in.

/** What storage holds: the document's text and its revision, 0 when it was saved without one. */
export interface Stored {
  rev: number;
  text: string;
}

export interface TabStore<D> {
  read(): Stored | null | "failed";
  /** null when the text is not a document this version can open. */
  decode(text: string): D | null;
  encode(doc: D): string;
  write(rev: number, doc: D): boolean;
  /** Keeps the document that was not chosen as the other copy, with the texts that are in no document because of an error. */
  keep(doc: D, texts?: Texts): boolean;
  /** Keeps a stored text that can't be read. */
  setAside(): boolean;
}

/** What was typed and has an error, by its box. */
export type Texts = { arch?: string; model?: string };

export interface TabView<D> {
  past: D[];
  present: D;
  future: D[];
  /** The document on screen is not what is stored, because a save failed or a clash is open. */
  unsaved: boolean;
  failed: boolean;
  clash: boolean;
}

const HISTORY_LIMIT = 100;
const same = (a: Stored | null, b: Stored | null) => a?.rev === b?.rev && a?.text === b?.text;

/**
 * Opens the document in one tab. Every change is saved at once, after a look at what is stored; another tab's document is taken
 * or asked about, never replaced.
 *
 * # Performance & Risk Budget
 * - Tier: P1 (save a change < 300 ms)
 * - Complexity: O(z) per change or storage event where z = document size: one encode, one text comparison; another tab's document is decoded once more
 * - Cyclomatic Complexity (CC): 1 counted by hand; target <= 12
 * - Branch Coverage: test/document-tab.test.ts reaches every branch; the app's code is not in the measured lcov; target >= 80%
 * - CRAP Score: 1.0 at full coverage; threshold <= 15
 * - Largest nested function: `settle`, CC 9
 * - Caching: none
 */
export function createDocumentTab<D extends object>(
  store: TabStore<D>,
  start: { doc: D; previous?: D; saved: Stored | null; failed: boolean },
  onChange: () => void,
) {
  let view: TabView<D> = { past: start.previous ? [start.previous] : [], present: start.doc, future: [], unsaved: false, failed: start.failed, clash: false };
  let base = start.saved; // what this tab last saved or took
  let running = false; // the last step is a run of typing, not saved yet
  let highest = base?.rev ?? 0; // a save by a tab from before revisions must not lower it
  const taken = new WeakSet<D>(); // documents another tab made: Undo past one would replace that tab's work

  const set = (change: Partial<TabView<D>>) => {
    view = { ...view, ...change };
    onChange();
  };
  const step = (doc: D) => ({ past: [...view.past, view.present].slice(-HISTORY_LIMIT), present: doc, future: [] });
  const agree = (stored: Stored, change: Partial<TabView<D>> = {}) => {
    base = stored;
    highest = Math.max(highest, stored.rev);
    set({ ...change, unsaved: false, failed: false, clash: false });
  };
  const take = (stored: Stored, doc: D) => {
    taken.add(doc);
    agree(stored, step(doc));
  };
  const write = (stored: Stored | null) => {
    const rev = Math.max(stored?.rev ?? 0, highest) + 1;
    if (store.write(rev, view.present)) agree({ rev, text: store.encode(view.present) });
    else set({ unsaved: true, failed: true, clash: false });
  };

  /** Saves the document on screen, unless what is stored is another tab's work. */
  const settle = (asks = false) => {
    const stored = store.read();
    if (stored === "failed") return set({ unsaved: true, failed: true });
    if (stored?.text === store.encode(view.present)) return agree(stored);
    if (stored && (asks || view.clash || !same(stored, base))) {
      if (store.decode(stored.text)) return set({ unsaved: true, clash: true });
      if (!store.setAside()) return set({ unsaved: true, failed: true });
    }
    write(stored);
  };

  /** Ends a run of typing: it is saved, or it is no step when it ends where it started. */
  const endRun = () => {
    if (!running) return;
    running = false;
    const { past, present } = view;
    if (past[past.length - 1] === present) set({ past: past.slice(0, -1) });
    else settle();
  };

  return {
    get view() {
      return view;
    },
    save: () => settle(),
    /** What the next edit of a run is made from, so a run is one step and one timeline entry (spec 091 FR-004). */
    runStart: () => (running ? view.past[view.past.length - 1] : view.present),
    /** An edit in a run of typing, made from `runStart`. */
    type(doc: D) {
      if (doc === view.present) return;
      set(running ? { present: doc } : step(doc));
      running = true;
    },
    endRun,
    commit(doc: D) {
      endRun();
      if (doc === view.present) return;
      set(step(doc));
      settle();
    },
    undo() {
      endRun();
      const { past, present, future } = view;
      if (!past.length) return;
      set({ past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] });
      settle(taken.has(present));
    },
    // Taking a document empties the redo list, so a redo never goes past another tab's work.
    redo() {
      endRun();
      const { past, present, future } = view;
      if (!future.length) return;
      set({ past: [...past, present], present: future[0], future: future.slice(1) });
      settle();
    },
    /** Another tab may have saved. `asks` when this tab holds a text that is in no document yet. */
    heard(asks = false) {
      endRun();
      const stored = store.read();
      if (stored === "failed" || !stored || same(stored, base)) return;
      if (stored.text === store.encode(view.present)) return agree(stored);
      const doc = store.decode(stored.text);
      if (!doc) return;
      // Storage has no lock: two tabs saving in the same instant write the same revision, and a tab from before revisions writes none.
      if (asks || view.unsaved || (base && stored.rev <= base.rev)) return set({ unsaved: true, clash: true });
      take(stored, doc);
    },
    keepMine() {
      const stored = store.read(); // newer than the one asked about if its event has not arrived yet
      if (stored === "failed") return set({ failed: true });
      const doc = stored && store.decode(stored.text);
      if (stored && !(doc ? store.keep(doc) : store.setAside())) return set({ failed: true });
      base = stored; // it is safe now, so a failed write is tried again as an ordinary save
      write(stored);
    },
    /** Whether the other document was taken: `texts` are kept with this one then, and are free to go from the screen. */
    loadOther(texts?: Texts) {
      const stored = store.read();
      const doc = stored && stored !== "failed" ? store.decode(stored.text) : null;
      if (!stored || stored === "failed" || !doc) {
        settle(); // nothing to load: save this one
        return false;
      }
      if (!store.keep(view.present, texts)) {
        set({ failed: true });
        return false;
      }
      take(stored, doc);
      return true;
    },
  };
}

export type DocumentTab<D extends object> = ReturnType<typeof createDocumentTab<D>>;
