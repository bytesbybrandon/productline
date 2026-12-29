// The landing page's script (spec 094): the rename, the line through the name, and the sentence. shared.ts has what the docs page does too.
import { modelOf, playLink } from "./sentence";
import type { View } from "./room";
import { all, cut, get, human, NAME, roomInPlace, type Room } from "./shared";

/* ---------- one name on three sides ---------- */

const LABEL = human(NAME);
// Each text that holds the name, and how it is written there.
const texts = all("[data-name], svg :is(text, title), .gen h3, .gen button").flatMap((el): [Element, (name: string) => string][] => {
  const text = el.textContent!;
  if (text.includes(NAME)) return [[el, (name) => text.replace(NAME, () => name)]];
  return text === LABEL ? [[el, human]] : [];
});
const inRoom = roomInPlace(tour);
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

/* ---------- the Room turns once round by itself ---------- */

// In seconds. For the trial the address can say other times: ?first=1&stay=3&turn=1.5
const asked = new URLSearchParams(location.search);
const FIRST = Number(asked.get("first")) || 2; // short, so people see early that it turns
const STAY = Number(asked.get("stay")) || 4;
const TURN = Number(asked.get("turn")) || 1;

/** Turns the Room to each side and back to the corner. Whoever touches it stops it, and only the button starts it again. */
function tour({ turn }: Room) {
  const hero = get<HTMLElement>(".hero");
  const button = get<HTMLButtonElement>(".pause");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const round: View[] = ["Model", "Architecture", "Screens", "Corner"];
  let left: View[] = [];
  let seen = false;
  let timer = 0;
  /** Waits for the next turn, but only while somebody can see it. */
  const wait = (seconds = left.length < round.length ? STAY : FIRST) => {
    clearTimeout(timer);
    if (left.length && seen && !document.hidden) timer = window.setTimeout(next, seconds * 1000);
  };
  const play = (views: View[]) => {
    left = views;
    button.setAttribute("aria-label", (button.title = left.length ? "Pause the turning" : "Turn the room once round"));
    button.classList.toggle("is-playing", left.length > 0);
  };
  function next() {
    turn(left[0], TURN * 1000);
    play(left.slice(1));
    wait(TURN + STAY);
  }
  const stop = () => { play([]); wait(); };
  const start = () => play(round);
  button.addEventListener("click", () => { if (left.length) return stop(); start(); next(); });
  for (const what of ["pointerdown", "keydown", "focusin", "input"]) hero.addEventListener(what, (e) => {
    if ((e.target as Element).closest(".room, .stand, .name")) stop();
  });
  calm.addEventListener("change", stop);
  document.addEventListener("visibilitychange", () => wait());
  new IntersectionObserver(([place]) => { seen = place.isIntersecting; wait(); }, { threshold: 0.5 }).observe(get(".stand"));
  // Somebody can be in the field already, before the Room is there.
  if (calm.matches || get(".name").contains(document.activeElement)) stop(); else start();
}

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
  if (!three.clientHeight || getComputedStyle(line).display === "none") return;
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
