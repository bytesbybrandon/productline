import { useSyncExternalStore } from "react";
import { choose, watchChoices } from "@/hooks/use-model-view";

export type Mode = "dark" | "light";

// The page's own attribute is the mode: vite.config.ts's MODE_FIRST sets it before the first paint, and productline.css reads it.
const root = document.documentElement;
const current = (): Mode => (root.dataset.mode === "light" ? "light" : "dark");

function setMode(mode: Mode) {
  root.dataset.mode = mode;
  choose("mode", mode);
  // The drawing comes along, whatever "Light drawing" said before (FR-066).
  choose("lightBoard", null);
}

/** The page's mode, dark or light, and the switch to the other one (spec 078 FR-066). */
export function useMode() {
  const mode = useSyncExternalStore(watchChoices, current);
  const other: Mode = mode === "dark" ? "light" : "dark";
  return { mode, other, switchMode: () => setMode(other) };
}
