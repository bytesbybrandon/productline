import { useId, useRef } from "react";
import { toast } from "sonner";
import { AppWindow, Layers, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FindingMarks } from "@/components/model/FindingMarks";
import { ModelEditor, type EditorHandle } from "@/components/model/ModelEditor";
import { StatusLine } from "@/components/model/StatusLine";
import { switchFocus } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { formatEdit } from "@/lib/eventline-app";
import { cn } from "@/lib/utils";
import "./model-panel.css";

interface Props extends Pick<React.ComponentProps<typeof ModelEditor>, "lit" | "litName" | "soft" | "onCaret"> {
  p: ProjectTab;
  className?: string;
  /** The editor, for the drawing beside it (spec 078 FR-024). */
  editor?: React.RefObject<EditorHandle | null>;
  /** The model is drawn beside the text. */
  drawn?: boolean;
  /** The worst finding on each line that has one. */
  found?: React.ComponentProps<typeof FindingMarks>["found"];
  /** Takes what is typed in place of the project, and what stands around the editor, for the Screens side. */
  onType?: (text: string) => void;
  frame?: (editor: React.ReactNode) => React.ReactNode;
  /** What stands under the status line. */
  children?: React.ReactNode;
}

/**
 * The Model: the editor, its status line with Format, and the button that adds or hides Architecture (spec 071 FR-021
 * to FR-024, spec 074 FR-018 to FR-053). It is the page alone while Architecture is off, and the workspace's Model tab while on.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the editor
 * - Cyclomatic Complexity (CC): 7, and 7 in format, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e-productline covers each branch; target >= 70%
 * - CRAP Score: 7.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ModelPanel({ p, className, editor: given, drawn, found, onType = p.type, frame = (e) => e, children, ...marks }: Props) {
  const statusId = useId();
  const own = useRef<EditorHandle>(null);
  const editor = given ?? own;
  const format = () => {
    const r = formatEdit(p.record.text, editor.current?.selection() ?? [0, 0]);
    if (r && "refused" in r) toast.error(r.refused, { duration: 10000 });
    else if (r) editor.current?.apply(r.edit);
  };
  return (
    <div className={cn("space-y-2", className)}>
      {frame(<ModelEditor
        key={p.serial}
        handle={editor}
        text={p.record.text}
        readOnly={p.readOnly}
        names={p.names}
        errorLine={p.status.kind === "error" ? p.status.line : undefined}
        describedBy={statusId}
        autoFocus={p.focus}
        onFocused={p.tookFocus}
        onType={onType}
        onLeave={p.flush}
        {...marks}
      />)}
      {found && <FindingMarks key={`marks-${p.serial}`} found={found} />}
      <StatusLine id={statusId} status={p.status} drawn={drawn} readOnly={p.readOnly} onFormat={format} />
      {children}

      {!p.readOnly && !p.unreadable && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Aspect name="Architecture" icon={Layers} on={p.on} onAdd={p.addArchitecture} onHide={p.hideArchitecture} />
          <Aspect name="Screens" icon={AppWindow} on={p.screens} onAdd={() => { switchFocus.asked = true; p.addScreens(); }} onHide={p.hideScreens} />
        </div>
      )}
    </div>
  );
}

/** The button that adds a side to the project, or hides it. */
function Aspect({ name, icon, on, onAdd, onHide }: { name: string; icon: typeof Layers; on: boolean; onAdd: () => void; onHide: () => void }) {
  const Icon = on ? EyeOff : icon;
  return (
    <Button variant={on ? "outline" : "default"} className="rounded-xl" onClick={on ? onHide : onAdd}>
      <Icon className="mr-1.5 h-4 w-4" />
      {on ? "Hide" : "Add"} {name}
    </Button>
  );
}
