import { useLayoutEffect, useMemo } from "react";
import toolLibraryTokens from "@/examples/frontline/tool-library.tokens.json?raw";
import type { Part, Shown } from "@/lib/frontline";
import { CSS, drawScreen, placed, readTokens } from "@/lib/frontline-design";
import { face } from "@/lib/frontline-font";

// The tool library's full design in its own tokens.json, all of it drawn by the engine (spec 076 FR-026, FR-030).
// use-dressed.ts loads this file late, with the engine's design code.
const { theme } = readTokens(toolLibraryTokens);
const draw = (shown: Shown, at: number, state: string) => drawScreen(shown.result, { screen: shown.result.screens[at], state, theme });

/** The engine's styles, and the font on this page only: the app shows a font only where it is installed (spec 083 FR-009). */
export function Look() {
  useLayoutEffect(() => {
    if (face.status !== "loaded") return;
    document.fonts.add(face);
    return () => { document.fonts.delete(face); };
  }, []);
  return <style>{CSS}</style>;
}

/** One screen, by its place in the engine's result. */
export function Dressed({ shown, at, state = "normal" }: { shown: Shown; at: number; state?: string }) {
  const html = useMemo(() => ({ __html: draw(shown, at, state) }), [shown, at, state]);
  return <div className="dressed" dangerouslySetInnerHTML={html} />;
}

/** One part alone, taken from the screen the engine drew it on. */
export function DressedPart({ shown, part, state }: { shown: Shown; part: Part; state: string }) {
  const html = useMemo(() => {
    const at = shown.drawn.findIndex((s) => s.parts.includes(part));
    const is = (p: Part) => p.kind === part.kind && p.name === part.name;
    const n = placed(shown.drawn[at].parts).findIndex((p) => is(p.part) || p.acts.some(is));
    const host = document.createElement("div");
    host.innerHTML = draw(shown, at, state);
    host.firstElementChild!.replaceChildren(host.querySelectorAll(".g-part")[n]);
    return { __html: host.innerHTML };
  }, [shown, part, state]);
  return <div className="dressed" dangerouslySetInnerHTML={html} />;
}
