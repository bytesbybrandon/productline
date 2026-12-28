// A flow of the model as the page plays it (spec 085): the engine's own stops, with each screen under its name in the address.
// Type-strippable with no @/ import, so node --test runs it. Apart from frontline.ts, so the landing page does not load it.
import { human } from "./frontline-design.ts";
import { idOf, type Level } from "./frontline-view.ts";
import { walk, type Part, type Shown } from "./frontline.ts";

export interface Stop {
  /** The screen's name in the address, and as the model writes it. */
  id: string | null;
  screen: string | null;
  who: string[];
  sees: string[];
  /** The command's part on the screen: the engine's own object, which drawScreen marks. */
  press: Part | null;
  gaps: string[];
  /** The place in the flow's steps of the last step this stop covers. */
  at: number;
}
export interface Flow { name: string; steps: string[]; stops: Stop[]; screens: number; people: number }

/** Each flow with its stops. The end of a flow is the place after its last stop. */
export function flowsOf({ result, drawn }: Shown): Flow[] {
  return walk(result).map(({ flow, stops }) => {
    let at = -1;
    return {
      name: flow.name,
      steps: flow.steps.map((s) => s.name),
      screens: new Set(stops.flatMap((s) => s.screen ?? [])).size,
      people: new Set(stops.flatMap((s) => s.who)).size,
      stops: stops.map((s) => ({
        id: s.screen && idOf(drawn, drawn[result.screens.indexOf(s.screen)]),
        screen: s.screen && s.screen.name,
        who: s.who, sees: s.sees, press: s.pressed, gaps: s.gaps.map((g) => g.text), at: (at += s.steps.length),
      })),
    };
  });
}

/** The screen that is open at a stop, or at the end: its own, else the last one the flow was on. */
export const screenAt = ({ stops }: Flow, stop: number): string | null => stops.slice(0, stop + 1).filter((s) => s.id !== null).at(-1)?.id ?? null;

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** What the end of a flow says. A flow whose stops name no one, or no screen, does not count them. */
export const doneWith = (f: Flow): string => `${f.name} is complete: ${[count(f.steps.length, "step"), f.screens > 0 && count(f.screens, "screen"), f.people > 0 && count(f.people, "person", "people")].filter(Boolean).join(", ")}.`;

/** The line at a stop: who the person is and where, with what they see when there is nothing to press; and the name of the button to press. */
export function cueOf(stop: Stop, level: Level): { says: string; press: string | null } {
  const named = (name: string) => (level === "design" ? human(name) : name);
  if (stop.id === null) return { says: "This stop has no screen.", press: null };
  const on = stop.screen || "a screen with no name";
  const says = stop.who.length ? `You are the ${stop.who.join(" or the ")} on ${on}` : `The model does not say who is on ${on}`;
  if (stop.press) return { says: `${says}.`, press: named(stop.press.name) };
  return { says: `${says}. The screen shows ${stop.sees.map(named).join(" and ")}.`, press: null };
}
