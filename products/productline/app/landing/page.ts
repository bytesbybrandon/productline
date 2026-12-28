// The landing page's script (spec 094): the switch for light and dark, the rename, the line through the name, and the sentence.
import { modelOf, playLink } from "./sentence";
import "./page.css";

const get = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];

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

/* ---------- one name on three sides ---------- */

const OLD = "openInvoice";
const LABEL = "Open invoice";
/** A long name as the drawings have room for it: 12 characters. */
const cut = (name: string) => (name.length > 12 ? `${name.slice(0, 11)}…` : name);
/** A name as frontline writes it on a screen. */
const human = (name: string) => {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};
// Each text that holds the name, and how it is written there.
const texts = all("[data-name], svg :is(text, title), .gen h3, .gen button").flatMap((el): [Element, (name: string) => string][] => {
  const text = el.textContent!;
  if (text.includes(OLD)) return [[el, (name) => text.replace(OLD, () => name)]];
  return text === LABEL ? [[el, human]] : [];
});
let inRoom = (_name: string) => {};
const rename = get<HTMLInputElement>("#rename");
function write() {
  const name = rename.value.replace(/\W/g, "").replace(/^[\d_]+/, "");
  if (name !== rename.value) rename.value = name;
  if (!name) return; // an empty field keeps the last name
  for (const [el, as] of texts) el.textContent = as(cut(name));
  inRoom(name);
}
rename.addEventListener("input", write);
write(); // a browser can fill the field again after a reload

/* ---------- the line through the name (FR-008, FR-009) ---------- */

const three = get<HTMLElement>(".three");
const line = get<SVGElement>(".line");
/**
 * Goes from the command to the service and on to the form, between the service's two callers, so it crosses no other box.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (page script, run when the drawings change size)
 * - Complexity: O(N) where N = boxes in the small architecture drawing
 * - Cyclomatic Complexity (CC): 3 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured; e2e-productline/landing.spec.ts reaches each branch
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function draw() {
  if (three.hidden || getComputedStyle(line).display === "none") return;
  const from = three.getBoundingClientRect();
  const box = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { left: r.left - from.left, right: r.right - from.left, top: r.top - from.top, bottom: r.bottom - from.top, y: (r.top + r.bottom) / 2 - from.top };
  };
  const command = box(get(".three [data-line=command]"));
  const service = box(get(".three [data-line=service]"));
  const form = box(get(".three [data-line=form]"));
  const [upper, lower] = all(".three .f-arch .al-node-box").map(box).filter((b) => b.right < service.left).sort((a, b) => a.top - b.top);
  const between = (upper.bottom + lower.top) / 2;
  const end = { x: form.left - 8, y: form.top + 12 };
  const curve = (x: number, y: number, toX: number, toY: number) => `C${(x + toX) / 2} ${y} ${(x + toX) / 2} ${toY} ${toX} ${toY}`;
  const d = `M${command.right} ${command.y}${curve(command.right, command.y, upper.left - 6, between)}H${upper.right}${curve(upper.right, between, service.left, service.y)}`
    + `M${service.right} ${service.y}${curve(service.right, service.y, end.x, end.y)}`;
  for (const path of line.querySelectorAll("path")) path.setAttribute("d", d);
  const dots = [[command.right, command.y], [service.left, service.y], [service.right, service.y], [end.x, end.y]];
  line.querySelectorAll("circle").forEach((dot, i) => { dot.setAttribute("cx", `${dots[i][0]}`); dot.setAttribute("cy", `${dots[i][1]}`); });
}
new ResizeObserver(draw).observe(three);
document.fonts.ready.then(draw);

/* ---------- the Room, which takes the place of the drawings (FR-015, FR-018) ---------- */

async function openRoom() {
  try {
    const { show } = await import("./room");
    const room = get<HTMLElement>(".room");
    inRoom = await show(room, OLD, cut, human);
    write(); // a name typed while the Room loaded
    room.hidden = false;
    three.hidden = true;
  } catch {
    root.classList.add("no-room"); // the drawings stay
  }
}
/** Loads the Room once, when its place is less than half a screen away. */
function waitForRoom() {
  new IntersectionObserver((places, seen) => {
    if (!places.some((place) => place.isIntersecting)) return;
    seen.disconnect();
    openRoom();
  }, { rootMargin: "50%" }).observe(get(".picture"));
}
if (document.readyState === "complete") waitForRoom(); else addEventListener("load", waitForRoom);

/* ---------- the first sentence ---------- */

const blanks = { who: get<HTMLInputElement>("#who"), does: get<HTMLInputElement>("#does"), fact: get<HTMLInputElement>("#fact") };
const open = get<HTMLAnchorElement>("#open");
const said = get("#said");
const app = open.href.split("#")[0];
const GOOD = said.textContent!;

/** Writes the model that the sentence says, or what to change. Returns the blank to change. */
function say(): HTMLInputElement | null {
  const model = modelOf({ who: blanks.who.value, does: blanks.does.value, fact: blanks.fact.value });
  const wrong = "wrong" in model ? blanks[model.blank] : null;
  for (const input of Object.values(blanks)) input.setAttribute("aria-invalid", String(input === wrong));
  if ("text" in model) {
    get("#model").textContent = model.text;
    open.href = playLink(app, model.text);
  }
  const words = "wrong" in model ? model.wrong : GOOD;
  if (said.textContent !== words) said.textContent = words;
  return wrong;
}
for (const input of Object.values(blanks)) {
  input.addEventListener("input", say);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) open.click(); });
}
open.addEventListener("click", (e) => {
  const wrong = say();
  if (!wrong) return;
  e.preventDefault();
  wrong.focus();
});
say();
