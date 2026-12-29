import { useEffect, useMemo, useState } from "react";
import type { EditorHandle } from "@/components/model/ModelEditor";
import { LOOSE, useShown } from "@/components/model/use-places";
import { later } from "@/hooks/use-later";
import { OPENS_AT, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { loadEngine } from "@/lib/eventline-app";
import type { Drawable } from "@/lib/model/board-view";
import { askedIn, contextsIn, EVERYTHING, lineOfContext, OVERVIEW, placeOf, type ContextRow, type Shown } from "@/lib/model/contexts-view";
import { boxesIn } from "@/lib/model/names";
import { contextsOfBox, opensOn } from "@/lib/model/one-context";

export interface Where {
  rows: ContextRow[];
  /** The context that is shown, the overview or everything. */
  shown: Shown;
  /** The engine's contexts are here. */
  ready: boolean;
  /** One line about the last thing asked for, until the next. */
  told: string;
  setTold: (words: string) => void;
  /** Opens a context, the overview or everything, and keeps the chosen name where it is one of its names. */
  open: (context: Shown) => void;
  /** Chooses a name, in its own context unless it is shown already. */
  find: (name: string) => void;
}

const useKit = later(() => Promise.all([import("@/components/productline/Where"), loadEngine()]).then(([kit, engine]) => ({ ...kit, engine })), "the contexts couldn't be loaded");

/**
 * The project's one context on the sides without eventline's drawing (spec 091 User Story 5): what is shown, the ways to go elsewhere,
 * and the row and the overview to put on the side. A name of another context, chosen anywhere, goes to that context.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(M) per model read, where M = its size: the engine's contexts; O(S) per chosen name where S = statements
 * - Cyclomatic Complexity (CC): 9 in the hook, and at most 8 in each inner function, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e one-context.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: the contexts, on the model
 */
export function useWhere(p: ProjectTab, v: ModelView, editor: React.RefObject<EditorHandle | null>, onFind?: () => void) {
  const [kit, retry] = useKit();
  const engine = typeof kit === "object" ? kit.engine : null;
  const model = p.names as Drawable | null;
  const { rows, names, shown: said, linked, ready } = useShown(engine, model, v);
  const [told, setTold] = useState("");
  const boxes = useMemo(() => (model ? boxesIn(model) : []), [model]);
  const choice = v.context ?? askedIn([...new Set(model?.contexts.map((c) => c.name))], names, v.part);
  const before = () => (choice ? choice.shown : model && !linked ? opensOn(model) : EVERYTHING);
  // Without the row there would be no way out of a context, so everything is shown.
  const shown = ready ? said : kit === "failed" ? EVERYTHING : before();
  const homes = (id: string | null) => {
    const box = model && id ? boxes.find((b) => b.id === id) : undefined;
    return box ? contextsOfBox(model!, box).filter((c) => contextsIn(rows).includes(c)) : [];
  };
  const go = (context: Shown, selected: string | null) => {
    setTold("");
    v.change({ context: { shown: context, among: contextsIn(rows), names }, selected, links: v.links && context === EVERYTHING, zoom: context === shown ? v.zoom : OPENS_AT });
  };
  useEffect(() => {
    if (!ready || !v.selected || shown === EVERYTHING) return;
    const own = homes(v.selected);
    if (shown === OVERVIEW ? true : own.length > 0 && !own.includes(shown)) go(own[0] ?? EVERYTHING, v.selected);
    // Only for another name: a choice of another context puts away a name that is not in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, v.selected]);
  const where: Where = {
    rows,
    shown,
    ready,
    told,
    setTold,
    open: (context) => {
      const known = !context || contextsIn(rows).includes(context);
      const to = known ? context : EVERYTHING;
      go(to, to === EVERYTHING || (to && homes(v.selected).includes(to)) ? v.selected : null);
      if (!known) setTold(LOOSE);
    },
    find: (name) => {
      const place = engine && model && placeOf(model, name, engine.contextOf(model, name), rows);
      if (!place) return;
      onFind?.();
      go(shown === EVERYTHING || (shown && homes(place.id).includes(shown)) ? shown : place.context, place.id);
    },
  };
  const lineOf = (context: Shown) => lineOfContext(model, context, p.record.text, p.namesText);
  // A context chosen in the row or by its card also brings its first line into view, as on the Model side.
  const chosen: Where = {
    ...where,
    open: (context) => {
      where.open(context);
      const now = lineOf(context);
      if (now) editor.current?.reveal(now);
    },
  };
  const row =
    typeof kit === "object" ? (
      model && <kit.Row where={chosen} model={model} />
    ) : (
      kit === "failed" && (
        <p role="alert" className="text-xs">
          The Context list did not load.{" "}
          <button type="button" className="sp-link" onClick={retry}>
            Try again
          </button>
        </p>
      )
    );
  const overview = shown !== OVERVIEW ? null : typeof kit === "object" ? <kit.Cards where={chosen} /> : <p role="status" className="mp-note text-sm text-muted-foreground">Loading the contexts.</p>;
  return { ...where, row, overview, starts: () => lineOf(shown) };
}
