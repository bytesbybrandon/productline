import { useEffect, useMemo, useState } from "react";
import type { EditorHandle } from "@/components/model/ModelEditor";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { blockSpans } from "@/lib/eventline-app";
import { boxAt, litLines } from "@/lib/model/board-lines";
import type { Drawable } from "@/lib/model/board-view";
import { boxesIn, idOfName, linesOfId, namesOfBox, nextOf } from "@/lib/model/names";

export type Chosen = ReturnType<typeof useChosen>;

/**
 * The project's chosen name, for the sides without eventline's drawing (spec 091 FR-012 to FR-017): what it is called there, its
 * lines in the model's text, and the ways to choose another.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(S) per model read and O(T) per key, where S, T = statements and text length
 * - Cyclomatic Complexity (CC): 5, and at most 5 in each inner function, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e one-name.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: the boxes on the model, the lines on the text
 */
export function useChosen(p: ProjectTab, v: ModelView) {
  const { text } = p.record;
  const { namesText } = p;
  const { selected, change } = v;
  const model = p.names as Drawable | null;
  const boxes = useMemo(() => (model ? boxesIn(model) : []), [model]);
  // The other names of the part that was pressed, for as long as that press is what chose the name.
  const [pressed, setPressed] = useState<{ id: string; also: string[] } | null>(null);
  const also = pressed && pressed.id === selected ? pressed.also : null;
  const box = boxes.find((b) => b.id === selected);
  const names = useMemo(() => (model && box ? namesOfBox(model, box) : []), [model, box]);
  const comments = useMemo(() => blockSpans(namesText), [namesText]);
  const linesOf = (id: string) => litLines(linesOfId(boxes, id, namesText, comments), text, namesText);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lit = useMemo(() => (selected ? linesOf(selected) : []), [selected, boxes, text, namesText, comments]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const soft = useMemo(() => (also ?? []).flatMap(linesOf).filter((n) => !lit.includes(n)), [also, lit]);

  // Two contexts can have the name: the one that is shown comes first.
  const here = v.context?.shown;
  const idOf = (name: string) => (model ? ((here && idOfName(model, boxes, `${here}.${name}`)) || idOfName(model, boxes, name)) : null);
  return {
    id: selected,
    boxes,
    /** What the name is called in archline, the exact one first; empty when the model gives it no name. */
    names,
    /** The name as it is written in the model. */
    label: box?.label,
    /** The lines of the name in the text as it is now, and those of the others of its kind that a pressed part stands for. */
    lit,
    soft,
    /** Chooses a name of the model, or none; false for one that the model does not have. */
    choose: (name: string | null) => {
      const id = name === null ? null : idOf(name);
      if (name !== null && !id) return false;
      change({ selected: id });
      return true;
    },
    /** A part that stands for some names was pressed: its first, or the next one (FR-014). False when the model has none of them. */
    press: (refs: string[]) => {
      const ids = [...new Set(refs.flatMap((ref) => idOf(ref) ?? []))];
      if (!ids.length) return false;
      const next = nextOf(boxes, ids, selected);
      setPressed(next);
      change({ selected: next.id });
      return true;
    },
    /** The caret is at a place in the model's text; it says nothing while the text is ahead of the model, as on the Model side. */
    atCaret: (caret: number | null) => {
      if (caret !== null && text === namesText) change({ selected: boxAt(boxes, text, caret, model?.actors) });
    },
  };
}

/** Brings the chosen name's first line into view when the text appears and when the name is chosen elsewhere than in this text. With no name, a text that appears opens where the context `starts`. */
export function useShowsName({ id, lit }: Pick<Chosen, "id" | "lit">, editor: React.RefObject<EditorHandle | null>, starts: () => number | undefined, textless = false) {
  useEffect(() => {
    const line = textless || id ? undefined : starts();
    if (line && editor.current?.caret() === null) editor.current.reveal(line);
    // Only for a text that appears: putting a name away must not move it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textless]);
  useEffect(() => {
    if (!textless && lit[0] && editor.current?.caret() === null) editor.current.reveal(lit[0]);
    // Only for another name or a text that comes back: typing moves the lines too, and must not scroll the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, textless]);
}
