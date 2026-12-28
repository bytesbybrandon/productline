import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Screen } from "@/components/frontline/Screen";
import { isStill } from "@/hooks/use-peeling";
import type { Shown } from "@/lib/frontline";
import { CUT, sweepAt } from "@/lib/frontline-film";
import { reportError } from "@/lib/report-error";

const NAME = "CataloguePage";
type Late = typeof import("@/components/frontline/landing/Dressed");

/**
 * One screen as a wireframe and in its tokens.json, with a slider that moves the edge between them (spec 076 US5).
 * The design's code loads when the section is a window's height away; until then, or if it can't load, the wireframe fills the frame.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(p) once per look where p = the screen's parts; moving the edge draws neither again
 * - Cyclomatic Complexity (CC): 2 measured by ESLint's complexity rule, its callbacks 3; target <= 15
 * - Branch Coverage: e2e-frontline only; not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: both drawn looks, per engine result
 */
export const Dress = memo(function Dress({ shown }: { shown: Shown }) {
  const frame = useRef<HTMLDivElement>(null);
  const sweep = useRef(0);
  const [late, setLate] = useState<Late | null>(null);
  const [cut, setCut] = useState(100); // how much of the width the wireframe has, in percent
  const at = shown.drawn.findIndex((s) => s.name === NAME);

  useEffect(() => {
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      Promise.all([import("@/components/frontline/landing/Dressed"), import("@/lib/frontline-font").then((font) => font.ready)]).then(([m]) => setLate(m)).catch( (error) => reportError(error, "the full design did not load, so the landing page shows the wireframe"));
    }, { rootMargin: "100% 0px" });
    near.observe(frame.current!);
    return () => near.disconnect();
  }, []);

  useEffect(() => {
    if (!late) return;
    if (isStill()) return setCut(CUT);
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const next = sweepAt(now - start);
        setCut(next);
        if (next > CUT) sweep.current = requestAnimationFrame(step);
      };
      sweep.current = requestAnimationFrame(step);
    }, { threshold: 0.45 });
    seen.observe(frame.current!);
    return () => { seen.disconnect(); cancelAnimationFrame(sweep.current); };
  }, [late]);

  const wire = useMemo(() => <Screen screen={shown.drawn[at]} all={shown.drawn} system={shown.system} state="normal" onGo={() => {}} />, [shown, at]);
  const dressed = useMemo(() => late && <late.Dressed shown={shown} at={at} />, [late, shown, at]);
  const wireframe = Math.round(cut);
  return (
    <section className="dress" aria-labelledby="dress-h">
      <div className="dress__say">
        <h2 id="dress-h">Settle it in pencil. Then put your brand on.</h2>
        <p>Drag across the screen. The left side has only the model's own names. The right side takes its colors, type and spacing from your <code>tokens.json</code>. frontline never makes up a brand for you.</p>
      </div>
      <div className="dress__frame" ref={frame} style={{ "--cut": `${cut}%` } as CSSProperties}>
        <div className="look" inert>{wire}</div>
        {dressed && (
          <>
            <div className="look look--dressed" inert>{dressed}</div>
            <input type="range" min="0" max="100" step="any" value={cut} aria-label="Where the wireframe ends and the full design starts" aria-valuetext={`${wireframe}% wireframe, ${100 - wireframe}% full design`}
              onChange={(e) => { cancelAnimationFrame(sweep.current); setCut(Number(e.target.value)); }} />
            <span className="tag tag--wire" aria-hidden="true">Wireframe</span>
            <span className="tag" aria-hidden="true">tokens.json</span>
          </>
        )}
      </div>
    </section>
  );
});
