import { useEffect, useState } from "react";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { runFrontline, type Shown } from "@/lib/frontline";
import { screensWith } from "@/lib/frontline-lines";
import { idOf, MOST } from "@/lib/frontline-view";

/** The Screens side's own run of the engine, and how it shows a screen. */
export interface Stage { shown: Shown | null; show: (screen: string, state: string, at: { line: number }) => void }

/** The engine's last run that worked on the model as it was read, after the page has painted, unless the side has its own. */
function useShown(p: ProjectTab, stage?: Stage): Shown | null {
  const [own, setOwn] = useState<Shown | null>(null);
  const { namesText, parse } = p;
  const given = stage !== undefined;
  useEffect(() => {
    if (given || namesText.length > MOST) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = window.setTimeout(() => {
      const r = runFrontline(namesText, undefined, parse);
      if (r.ok) setOwn(r);
    }); });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [given, namesText, parse]);
  return stage ? stage.shown : own;
}

/**
 * The screens that have the chosen name, or the one that is suggested for it, which counts as one thing to check (spec 091 FR-024, M45).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(n) per model read where n = its size, the engine's run; O(p) per render where p = parts of the screens
 * - Cyclomatic Complexity (CC): 7 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e sides-panel.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 7.0 at full coverage; threshold <= 25
 * - Caching: the engine's run, on the model's text
 */
export function OnScreens({ p, v, line, stage, onMissing }: { p: ProjectTab; v: ModelView; line: number; stage?: Stage; onMissing: (n: number) => void }) {
  const shown = useShown(p, stage);
  const all = shown ? screensWith(shown.drawn, line) : [];
  const stated = all.filter((s) => s.stated);
  const missing = all.length > 0 && !stated.length;
  useEffect(() => {
    onMissing(missing ? 1 : 0);
    return () => onMissing(0);
  }, [missing, onMissing]);
  if (!shown) return null;
  if (!all.length) return <p>It is on no screen, and it needs none.</p>;
  const names = (missing ? all : stated).map((s, i) => <span key={idOf(shown.drawn, s)}>{i ? ", " : ""}<code>{s.name}</code></span>);
  if (!missing) return <p>On {names}.</p>;
  return (
    <>
      <p>On no screen yet. Suggested for {names}.</p>
      <button type="button" className="sp-do" onClick={() => (stage ? stage.show(idOf(shown.drawn, all[0]), "normal", { line }) : v.showSide("screens"))}>
        Show it on Screens
      </button>
    </>
  );
}
