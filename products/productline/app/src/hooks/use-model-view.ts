import { useState, useSyncExternalStore } from "react";
import type { ProjectTab } from "@/hooks/use-project";
import type { Diagram } from "@/lib/model/board-view";
import type { Zoom } from "@/lib/model/board-zoom";
import type { Profile } from "@/lib/model/findings";
import type { Choice } from "@/lib/model/contexts-view";
import { sideOf, type Side } from "@/lib/model/side";
import { prefKey, type Preference } from "@/lib/preferences";
import { reportError } from "@/lib/report-error";

/** How the open project is looked at; it lasts as long as the project is open in this tab (spec 078 data-model.md View). */
export interface View {
  /** The id of the selected box. */
  selected: string | null;
  diagram: Diagram;
  zoom: Zoom;
  /** The context, the overview or everything; undefined until a model decides. */
  context?: Choice;
  /** Links between the diagrams are drawn. */
  links: boolean;
  /** The panel under the drawing is open. */
  unfolded: boolean;
  /** Which of eventline's checks run. */
  profile: Profile;
}
/** What a drawing opens at, as in eventline's app (spec 078 FR-013). */
export const OPENS_AT: Zoom = "height";
const START: View = { selected: null, diagram: "eventmodel", zoom: OPENS_AT, links: false, unfolded: false, profile: "core" };

export type ModelView = ReturnType<typeof useModelView>;

/** The selected name and the shown side, in one place that needs no drawing, so another aspect can share them (spec 078 FR-024). */
export function useModelView(p: ProjectTab) {
  const [held, setHeld] = useState({ serial: p.serial, view: { ...START, ...p.opensAt } });
  const view = held.serial === p.serial ? held.view : { ...START, ...p.opensAt };
  const change = (patch: Partial<View>) =>
    setHeld((h) => ({ serial: p.serial, view: { ...(h.serial === p.serial ? h.view : { ...START, ...p.opensAt }), ...patch } }));
  const sides: Side[] = ["model", ...(p.on ? (["architecture"] as const) : []), ...(p.screens ? (["screens"] as const) : [])];
  return { ...view, change, sides, side: sideOf(p.side, sides), showSide: p.showSide };
}

// Each side has its own switch, so the one that appears next takes the focus from the control that opened its side.
export const switchFocus = { asked: false };

// The choices as this page last read or made them, also for a browser that stores nothing.
const held = new Map<Preference, string | null>();
const watchers = new Set<() => void>();
export function watchChoices(told: () => void) {
  watchers.add(told);
  return () => void watchers.delete(told);
}

function readChoice(name: Preference) {
  if (!held.has(name)) {
    held.set(name, null);
    try {
      held.set(name, window.localStorage.getItem(prefKey(name)));
    } catch (error) {
      reportError(error, "a display choice couldn't be read");
    }
  }
  return held.get(name) ?? null;
}

/** Keeps a display choice in this browser; null forgets it. */
export function choose(name: Preference, next: string | null) {
  held.set(name, next);
  watchers.forEach((told) => told());
  try {
    if (next === null) window.localStorage.removeItem(prefKey(name));
    else window.localStorage.setItem(prefKey(name), next);
  } catch (error) {
    // Storage is unavailable: the choice lasts until the page closes.
    reportError(error, "a display choice couldn't be saved");
  }
}

/** A display choice kept in this browser (spec 078 FR-016): what was saved, or null, and how to change it. */
export function useChoice(name: Preference) {
  const value = useSyncExternalStore(watchChoices, () => readChoice(name));
  return [value, (next: string) => choose(name, next)] as const;
}
