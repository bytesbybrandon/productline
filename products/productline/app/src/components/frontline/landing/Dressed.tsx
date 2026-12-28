import { useMemo } from "react";
import toolLibraryTokens from "@/examples/frontline/tool-library.tokens.json?raw";
import type { Shown } from "@/lib/frontline";
import { CSS, drawScreen, readTokens } from "@/lib/frontline-design";

const { theme } = readTokens(toolLibraryTokens);

/** One screen of the tool library in its own tokens.json, by the engine (spec 076 FR-026). Dress.tsx loads this file late, with the engine's design code. */
export function Dressed({ shown, at }: { shown: Shown; at: number }) {
  const html = useMemo(() => ({ __html: drawScreen(shown.result, { screen: shown.result.screens[at], theme }) }), [shown, at]);
  return (
    <>
      <style>{CSS}</style>
      <div dangerouslySetInnerHTML={html} />
    </>
  );
}
