import { ContextBar } from "@/components/model/ContextBar";
import { ContextOverview } from "@/components/model/ContextOverview";
import { useNames } from "@/hooks/use-names";
import type { Where } from "@/hooks/use-where";
import type { Drawable } from "@/lib/model/board-view";

// The Context row and the overview on Architecture and Screens, which load with the drawing's code (spec 091 FR-034).

interface Props { where: Where; model: Drawable }

/** Which context is shown, the ones beside it, a name to find, and one line about the last thing asked for. */
export function Row({ where, model }: Props) {
  const [names, askNames] = useNames(model);
  return (
    <div onFocus={askNames}>
      <ContextBar rows={where.rows} shown={where.shown} names={names} onOpen={where.open} onFind={where.find} onTold={where.setTold} />
      <div role="status" data-testid="where-status">
        {where.told && <p className="mb-told text-xs">{where.told}</p>}
      </div>
    </div>
  );
}

export const Cards = ({ where }: Pick<Props, "where">) => <ContextOverview rows={where.rows} onOpen={where.open} />;
