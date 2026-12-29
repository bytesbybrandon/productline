// What both pages of the site do (spec 094): the switch for light and dark, and the Room.
import "./page.css";
import type { About, View } from "./room";

export type Room = { turn: (to: View, time?: number) => void; about: (to: About) => void };

export const get = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
export const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];

/* ---------- light and dark: the app's own switch and saved choice (spec 078 FR-066) ---------- */

const root = document.documentElement;
const mode = get<HTMLButtonElement>(".mode");
function nameMode() {
  mode.title = `Switch to ${root.dataset.mode === "dark" ? "light" : "dark"} mode`;
  mode.setAttribute("aria-label", mode.title);
}
mode.addEventListener("click", () => {
  const to = root.dataset.mode === "dark" ? "light" : "dark";
  root.dataset.mode = to;
  get<HTMLMetaElement>("meta[name=color-scheme]").content = to;
  try { localStorage.setItem("productline.v1.ui.mode", to); } catch { /* Storage is blocked: the choice lasts until the page is closed. */ }
  nameMode();
});
nameMode();

/* ---------- the Room; the three drawings show only where it cannot load (FR-015, FR-018) ---------- */

/** The command that both pages follow over the three sides. */
export const NAME = "openInvoice";
/** A long name as the drawings have room for it: 12 characters. */
export const cut = (name: string) => (name.length > 12 ? `${name.slice(0, 11)}…` : name);
/** A name as frontline writes it on a screen. */
export const human = (name: string) => {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};

/** Loads the Room once, when its place is less than half a screen away, and gives it to `ready`. Returns what renames its command, before it is there too. */
export function roomInPlace(ready: (room: Room) => void): (name: string) => void {
  let name = NAME;
  let rename = (_name: string) => {};
  async function openRoom() {
    try {
      const { show } = await import("./room");
      const room = get<HTMLElement>(".room");
      const shown = await show(room, NAME, cut, human);
      rename = shown.rename;
      rename(name); // one typed while the Room loaded
      room.hidden = false;
      ready(shown);
    } catch {
      root.classList.add("no-room"); // the drawings stay
    }
  }
  const wait = () => new IntersectionObserver((places, seen) => {
    if (!places.some((place) => place.isIntersecting)) return;
    seen.disconnect();
    openRoom();
  }, { rootMargin: "50%" }).observe(get(".picture"));
  if (document.readyState === "complete") wait(); else addEventListener("load", wait);
  return (to) => rename((name = to));
}
