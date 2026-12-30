import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ProjectTab } from "@/hooks/use-project";
import { renamed, type Box } from "@/lib/model/board-lines";
import type { Diagram, Drawable } from "@/lib/model/board-view";
import type { Zoom } from "@/lib/model/board-zoom";
import type { Choice, Shown } from "@/lib/model/contexts-view";
import type { Profile } from "@/lib/model/findings";
import { boxesIn } from "@/lib/model/names";
import { sideOf, type Side } from "@/lib/model/side";
import { prefKey, type Preference } from "@/lib/preferences";
import { reportError } from "@/lib/report-error";
import { CHOSEN_BEFORE, MODEL_ONLY } from "@/lib/words";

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
  /** Architecture opens on its Arch tab, as `billing.arch` asks. */
  archText: boolean;
  /** A line of the `.arch` text to select there, once. */
  archLine: number | null;
  /** Architecture's text panel as the person left it; undefined until they open or close it. */
  textPanel?: boolean;
}
/** What a drawing opens at, as in eventline's app (spec 078 FR-013). */
export const OPENS_AT: Zoom = "height";
const START: View = { selected: null, diagram: "eventmodel", zoom: OPENS_AT, links: false, unfolded: false, archText: false, archLine: null };

export type ModelView = ReturnType<typeof useModelView>;

/** Whether Architecture's text panel is open at first: below 1024 px it lies over the drawing, so there it waits for the person or for a press that asks for its text (spec 071 FR-022). */
export const panelOpens = (v: ModelView) => v.archText || v.archLine !== null || (v.textPanel ?? window.innerWidth >= 1024);

/** The selected name and the shown side, in one place that needs no drawing, so another aspect can share them (spec 078 FR-024). */
export function useModelView(p: ProjectTab) {
  const [held, setHeld] = useState({ serial: p.serial, view: { ...START, ...p.opensAt } });
  const view = held.serial === p.serial ? held.view : { ...START, ...p.opensAt };
  const change = (patch: Partial<View>) => {
    setHeld((h) => ({ serial: p.serial, view: { ...(h.serial === p.serial ? h.view : { ...START, ...p.opensAt }), ...patch } }));
    const { diagram, links } = patch;
    p.setLook({ ...(diagram && { diagram }), ...(links !== undefined && { links }) });
  };
  const sides: Side[] = MODEL_ONLY ? ["model"] : ["model", ...(p.on ? (["architecture"] as const) : []), ...(p.screens ? (["screens"] as const) : [])];
  const side = sideOf(p.side, sides);
  useRetyped(p, side, view.selected, (selected) => change({ selected }));
  const showSide = (to: Side, archText = false, archLine: number | null = null) => {
    change({ archText, archLine });
    p.showSide(to);
  };
  return {
    ...view,
    profile: p.profile,
    setProfile: (profile: Profile) => p.setLook({ profile }),
    /** What the address says about the context; `context` is what is shown, once the model is read. */
    part: p.part,
    /** Without a context, a link that names a box or asks for links opens everything. */
    named: !!(view.selected || view.links || p.opensAt.selected || p.opensAt.links),
    setPart: (part?: Shown) => part !== p.part && p.setLook({ part }),
    change,
    sides,
    side,
    showSide,
    switched: p.switched,
  };
}

/** Keeps a name chosen when it is retyped on a side without eventline's drawing, which does it on the Model side (spec 091 User Story 3.4). */
function useRetyped(p: ProjectTab, side: Side, selected: string | null, choose: (id: string | null) => void) {
  const was = useRef<{ serial: number; model: unknown; boxes: Box[] } | null>(null);
  useEffect(() => {
    if (was.current?.model === p.names && was.current?.serial === p.serial) return;
    const before = was.current?.serial === p.serial ? was.current.boxes : [];
    const boxes = p.names ? boxesIn(p.names as Drawable) : [];
    was.current = { serial: p.serial, model: p.names, boxes };
    if (side !== "model" && selected && before.some((b) => b.id === selected)) {
      const now = renamed(before, boxes, selected);
      if (now !== selected) choose(now);
    }
  });
}

// Each side has its own switch, so the one that appears next takes the focus from the control that opened its side.
export const switchFocus = { asked: false };
// The part of the panel under the drawing whose heading takes the focus from a control that went away.
export const panelFocus: { asked: Side | null } = { asked: null };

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
      const get = (key: string) => window.localStorage.getItem(key);
      held.set(name, get(prefKey(name)) ?? CHOSEN_BEFORE(name, get));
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
