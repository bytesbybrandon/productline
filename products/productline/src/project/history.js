// Undo and bursts for one tab, in memory (spec 069 FR-018 to FR-023, "Bursts and undo"). Timers come from an injected
// scheduler, so tests fire them by hand.
import { architectureOn } from './record.js';
import { burstEntry } from './architecture.js';

export const BURST_MS = 2000;
export const UNDO_LIMIT = 100;
const TEXT_PARTS = ['model', 'architecture', 'screens'];
const archText = (record) => record.project?.architecture?.text;
const tokens = (record) => record.project?.screens?.tokens;

/**
 * `onEnd(step)` writes a finished burst and returns the store's result; a step is kept only when that write worked.
 * `undo()` and `redo()` return `[from, to]` for the store's `apply`, so another tab's later changes are kept, not lost.
 */
export function createHistory({ schedule, onEnd, limit = UNDO_LIMIT }) {
  let done = [];
  let undone = [];
  let burst = null;

  function push(step) {
    done = [...done, step].slice(-limit);
    undone = [];
  }
  function flush() {
    if (!burst) return null;
    const { start, latest, cancel } = burst;
    burst = null;
    cancel();
    // A burst whose text ends where it started changed nothing: no write, no step (spec 071 owner call).
    if ([(r) => r.text, archText, tokens].every((of) => of(latest) === of(start))) return null;
    const result = onEnd({ before: start, after: latest });
    // The step keeps this tab's own version, so undo reverts only what this tab changed, never another tab's merged-in work.
    if (result.ok) push({ before: start, after: result.mine ?? result.record });
    return result;
  }
  // Undo moves a step from done to undone, redo back; both end the burst first, which may add a step.
  function undo() {
    flush();
    const step = done.at(-1);
    if (!step) return null;
    done = done.slice(0, -1);
    undone = [...undone, step];
    return [step.after, step.before];
  }
  function redo() {
    flush();
    const step = undone.at(-1);
    if (!step) return null;
    undone = undone.slice(0, -1);
    done = [...done, step];
    return [step.before, step.after];
  }
  return {
    // An edit of the model's text, the .arch text or the tokens file: the first starts a burst, each one pushes its end 2 s on.
    // While a slider or a color is held, no pause ends it; the edit that says it was let go has the pause again.
    edit(before, after, held = false) {
      if (burst) burst.cancel();
      burst = { start: burst?.start ?? before, latest: after, cancel: held ? () => {} : schedule(flush, BURST_MS) };
    },
    // Any other change ends the burst and is a step of its own.
    change(before, after) {
      flush();
      push({ before, after });
    },
    flush,
    undo,
    redo,
    // A change from another tab ends the burst; a text change there clears this list (FR-023).
    external(record, changedParts) {
      flush();
      if (changedParts.some((p) => TEXT_PARTS.includes(p))) { done = []; undone = []; }
    },
    size: () => done.length,
  };
}

const withArch = (r, text) => ({ ...r, project: { ...r.project, architecture: { ...r.project.architecture, text } } });

// The usual onEnd: one write, with one timeline entry when Architecture is on (FR-020). `drawn()` gives the .arch texts that
// were drawn before and after the burst, which the entry compares, because a text is saved with its errors (spec 091 FR-005).
export function writeBurst(store, deps, drawn = () => []) {
  return ({ before, after }) => {
    const [from = archText(before), to = archText(after)] = drawn();
    const entry = architectureOn(before) && architectureOn(after) ? burstEntry(withArch(before, from), withArch(after, to), deps) : null;
    const a = after.project?.architecture;
    const mine = entry ? { ...after, project: { ...after.project, architecture: { ...a, timeline: [...(a.timeline ?? []), entry] } } } : after;
    const result = store.write(before, mine);
    return result.ok ? { ...result, mine } : result;
  };
}
