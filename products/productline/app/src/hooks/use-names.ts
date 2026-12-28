import { useEffect, useMemo, useState } from "react";
import { loadCompletion, type NamesFrom } from "@/lib/eventline-app";
import type { Drawable } from "@/lib/model/board-view";
import { namesOf } from "@/lib/model/contexts-view";

/** The names that can be found, read with completion's own reader. Where that file did not load, the rest works, and `ask` asks again. */
export function useNames(model: Drawable | null) {
  const [namesFrom, setNamesFrom] = useState<NamesFrom>(() => () => []);
  const ask = () => void loadCompletion().then((c) => setNamesFrom(() => c.namesFrom), () => {});
  useEffect(ask, []);
  const names = useMemo(() => (model ? namesOf(model, namesFrom(model)) : []), [model, namesFrom]);
  return [names, ask] as const;
}
