import { useContext, useLayoutEffect, useMemo, useRef } from "react";
import { NameButtons } from "@/hooks/use-name-buttons";
import { FILE, type EngineScreen, type Part, type Shown } from "@/lib/frontline";
import { drawPage, drawScreen, placed, type Theme } from "@/lib/frontline-design";
import type { Playing } from "@/lib/frontline-view";

// The full design (spec 083): the engine's own HTML and CSS, placed on the page. The engine escapes every text of the model and writes each
// token out again itself, so nothing of a file is markup here (spec 080 FR-022).

/** What the state changed on a screen, for the board to scroll to: the drawn part's place, and what to look for in it. */
function saidBy(drawn: ReturnType<typeof placed>, state: string): [number, string] {
  const [kind, name] = [state.slice(0, state.indexOf(":")), state.slice(state.indexOf(":") + 1)];
  if (kind === "reject") return [drawn.findIndex(({ part, acts }) => [part, ...acts].some((p) => p.kind === "command" && p.refusals.some((r) => r.code === name))), ".g-error, .f-film"];
  return [drawn.findIndex(({ part }) => part.kind === "view" && part.name === name), kind === "lag" ? ".g-lag" : ".g-empty, .f-film"];
}

interface Props { shown: Shown; at: number; state: string; theme: Theme | null; hrefs: Map<EngineScreen, string>; playing: Playing; onGo: (screen: string) => void; onPress: (p: Part) => void }

/**
 * One screen as people would see it. Its links are the app's own addresses and open in the app, its command buttons say what they would
 * record, and each part, and each button on a row, gets its line for the light.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(p + n) per drawing where p, n = the screen's parts and links
 * - Cyclomatic Complexity (CC): 2 measured by ESLint's complexity rule, its click handler 8 and its effect 5; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 8.0 at full coverage; threshold <= 25
 * - Caching: the HTML, per engine result, state, theme and address
 */
export function Design({ shown, at, state, theme, hrefs, playing, onGo, onPress }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const went = useRef(false);
  const is = useRef(new Map<Element, Part>());
  const { parts } = shown.drawn[at];
  const names = useContext(NameButtons);
  const html = useMemo(() => ({ __html: drawScreen(shown.result, { screen: shown.result.screens[at], state, press: playing?.press, next: "#stage", theme, systemName: shown.system ?? undefined, to: (s) => hrefs.get(s)! }) }), [shown, at, state, theme, hrefs, playing?.press]);
  useLayoutEffect(() => {
    const drawn = placed(parts);
    is.current = new Map();
    const mark = (el: HTMLElement, p: Part) => { el.dataset.line = String(p.line); is.current.set(el, p); };
    const sections = [...root.current!.querySelectorAll<HTMLElement>(".g-part")];
    sections.forEach((el, i) => {
      mark(el, drawn[i].part);
      const name = el.querySelector("h3");
      if (names && name && drawn[i].part.kind === "view" && !name.querySelector("button")) {
        const button = document.createElement("button");
        button.type = "button";
        button.append(...name.childNodes);
        name.append(button);
      }
      el.querySelectorAll(".g-acts").forEach((row) => row.querySelectorAll<HTMLElement>(".g-act").forEach((act, n) => mark(act, drawn[i].acts[n])));
    });
    const [i, what] = saidBy(drawn, state);
    sections[i]?.querySelector(what)?.setAttribute("data-said", "");
    // The pressed link went away with the old screen, so the focus goes to the one for the new screen, or to its title when a row opened it.
    if (went.current) {
      const title = root.current!.querySelector<HTMLElement>(".g-title")!;
      title.tabIndex = -1;
      (root.current!.querySelector<HTMLElement>('[aria-current="page"]') ?? title).focus({ preventScroll: true });
    }
    went.current = false;
  }, [html, parts, state, names]);
  const click = (e: React.MouseEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("a, :is(.g-form, .g-act) .g-btn");
    // The button to press in a flow is drawn as a link (spec 085).
    if (el instanceof HTMLAnchorElement && !el.classList.contains("is-next")) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // a new tab or window, as for any link
      e.preventDefault();
      went.current = !playing;
      onGo(new URLSearchParams(el.search || el.hash).get("screen")!);
    } else if (el) {
      e.preventDefault();
      onPress(is.current.get(el.closest(".g-act, .g-part")!)!);
    }
  };
  return <div ref={root} className="drawn" onClick={click} dangerouslySetInnerHTML={html} />;
}

/** The engine's whole page, in a frame that runs no script: the wireframe's, or the design's with its flows to click through.
 *  The base keeps the page's own # links in the frame, where they would else be links to the app. */
export function WholePage({ shown, design, theme }: { shown: Shown; design: boolean; theme: Theme | null }) {
  const html = useMemo(() => (design ? drawPage(shown.result, { file: FILE, theme, tokens: "tokens.json", systemName: shown.system ?? undefined }) : shown.html), [shown, design, theme]);
  return <iframe className="page" sandbox="" title={`frontline's ${design ? "design" : "wireframe"} page of this model`} srcDoc={html.replace("<head>", '<head><base href="about:srcdoc">')} />;
}
