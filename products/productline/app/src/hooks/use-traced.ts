import { useCallback, useEffect, useMemo, useState } from "react";
import type { View } from "@/lib/archline";

/** The project's chosen name, for a page that has one for all its sides (spec 091 FR-012 to FR-019). */
export interface ChosenName {
  id: string | null;
  /** What parts may call it in their `sourceRefs`, the exact one first. */
  names: string[];
  /** Chooses a name of the model, or none; false for a name that the model lacks. */
  choose: (name: string | null) => boolean;
  /** Chooses the first name of a pressed part, or the next one; false when the model has none of them. */
  press: (refs: string[]) => boolean;
}

/**
 * The name whose parts the workspace lights: the page's chosen one, unless a name that only archline has, such as "policy", is traced;
 * in archline's own app always the workspace's own.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view hook)
 * - Complexity: O(N) per view or name where N = names of all parts
 * - Cyclomatic Complexity (CC): at most 11, in the hook itself, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e one-name.spec.ts and archline's suite reach each branch; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: the names and the parts, on the view
 */
export function useTraced(view: View, nodeId: string | null, setNodeId: (id: string | null) => void, workflow: string | null, chosen?: ChosenName) {
  const [own, setOwn] = useState<string | null>(null);
  const id = chosen?.id;
  const names = chosen?.names;
  const choose = chosen?.choose;
  useEffect(() => setOwn(null), [id]);
  // Undo, reset or an import can take the name away.
  useEffect(() => {
    if (own && !view.nodes.some((n) => n.sourceRefs.includes(own))) setOwn(null);
  }, [view, own]);
  const refs = useMemo(() => (own ? [own] : (names ?? [])).filter((ref) => view.nodes.some((n) => n.sourceRefs.includes(ref))), [view, own, names]);
  const tracedIds = useMemo(
    () => new Set(refs.length ? view.nodes.filter((n) => n.sourceRefs.some((ref) => refs.includes(ref))).map((n) => n.id) : view.workflows.find((w) => w.name === workflow)?.nodeIds),
    [view, refs, workflow],
  );
  const clearRef = useCallback(() => {
    setOwn(null);
    choose?.(null);
  }, [choose]);
  // A name that was chosen elsewhere puts away the part that was pressed before it, and its own part comes into view.
  useEffect(() => {
    if (id && nodeId && !tracedIds.has(nodeId)) setNodeId(null);
    // Only for another name: a part without one can be pressed too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const away = id && !own && !nodeId;
  return {
    selectedRef: refs[0] ?? null,
    tracedIds,
    reveal: away ? view.nodes.find((n) => tracedIds.has(n.id))?.id : undefined,
    clearRef,
    /** Traces a name, or none. One that the model has becomes the page's; putting away archline's own leaves the page's. */
    traceRef: (ref: string | null) => {
      if (ref === null && !own) choose?.(null);
      setOwn(ref && choose?.(ref) ? null : ref);
    },
    /** A part was pressed: true when the page chose one of its names. */
    pressRefs: (node: string) => {
      const named = chosen?.press(view.nodes.find((n) => n.id === node)?.sourceRefs ?? []) ?? false;
      if (named) setOwn(null);
      return named;
    },
  };
}
