import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { ChosenName } from "@/hooks/use-traced";
import { archLines, wordAt } from "@/lib/model/names";

const MOVES = /^(Arrow(Left|Right|Up|Down)|Home|End|PageUp|PageDown)$/;

/**
 * The lines of the `.arch` text that hold the chosen name, marked on a copy of the text under its box (spec 091 FR-015). The box
 * wraps its lines, so the copy has the box's own width and wraps as it does. A click or a caret key on a name chooses it.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(L) per key where L = lines of the text
 * - Cyclomatic Complexity (CC): 5, in the effect that scrolls, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e one-name.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ArchMarks({ area, text, chosen, children }: { area: RefObject<HTMLTextAreaElement | null>; text: string; chosen: ChosenName; children: ReactNode }) {
  const copy = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = area.current!;
    const place = () => {
      copy.current!.style.width = `${box.clientWidth}px`; // without the scroll bar, when there is one
      copy.current!.style.transform = `translateY(${-box.scrollTop}px)`;
    };
    const watch = new ResizeObserver(place);
    watch.observe(box);
    box.addEventListener("scroll", place);
    return () => {
      watch.disconnect();
      box.removeEventListener("scroll", place);
    };
  }, [area]);
  // A name that was chosen elsewhere comes into view.
  const id = chosen.id;
  useEffect(() => {
    const box = area.current!;
    const line = copy.current!.querySelector<HTMLElement>("[data-lit-arch]");
    if (!line || document.activeElement === box) return;
    if (line.offsetTop < box.scrollTop || line.offsetTop + line.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = line.offsetTop - box.clientHeight / 4;
  }, [id, area]);
  const lit = new Set(archLines(text, chosen.names));
  const follow = () => chosen.choose(wordAt(text, area.current!.selectionStart));
  return (
    <div className="relative flex shrink-0 grow flex-col rounded-xl bg-card [&_textarea]:relative [&_textarea]:bg-transparent" onClick={follow} onKeyUp={(e) => MOVES.test(e.key) && follow()}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl border border-transparent" aria-hidden="true">
        <div ref={copy} className="relative whitespace-pre-wrap break-words px-3 py-2 font-mono text-xs leading-relaxed text-transparent">
          {text.split("\n").map((line, i) =>
            lit.has(i + 1) ? (
              <div key={i} className="-mx-3 border-l-4 border-primary bg-primary/10 pl-2 pr-3" data-lit-arch data-testid="arch-lit" data-line={i + 1}>
                {line}
              </div>
            ) : (
              <div key={i}>{line || "\u200b"}</div>
            ),
          )}
        </div>
      </div>
      {children}
    </div>
  );
}
