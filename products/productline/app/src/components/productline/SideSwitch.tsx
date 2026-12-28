import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useArchitecture } from "@/hooks/use-architecture";
import { switchFocus, type ModelView } from "@/hooks/use-model-view";
import type { Side } from "@/lib/model/side";

const NAMES: Record<Side, string> = { model: "Model", architecture: "Architecture", screens: "Screens" };

/** Which side of the project is shown, while it has more than one (spec 078 D5, FR-033). */
export function SideSwitch({ v }: { v: ModelView }) {
  const shown = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The workspace has two, one of them hidden.
    if (!switchFocus.asked || !shown.current?.offsetParent) return;
    shown.current.focus();
    switchFocus.asked = false;
  }, []);
  if (v.sides.length < 2) return null;
  return (
    <div role="group" aria-label="Side of the project" className="flex items-center gap-1" data-testid="side-switch">
      {v.sides.map((side) => (
        <Button
          key={side}
          data-side={side}
          ref={v.side === side ? shown : undefined}
          size="sm"
          variant={v.side === side ? "default" : "outline"}
          className="h-8 rounded-xl text-xs"
          aria-pressed={v.side === side}
          {...(side === "architecture" && { onPointerEnter: useArchitecture.ahead, onFocus: useArchitecture.ahead })}
          onClick={() => {
            switchFocus.asked = v.side !== side;
            v.showSide(side);
          }}
        >
          {NAMES[side]}
        </Button>
      ))}
    </div>
  );
}
