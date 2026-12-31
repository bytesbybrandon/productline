import { Button } from "@/components/ui/button";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { fileBase } from "@/lib/project";
import { CopyButton } from "./CopyForAi";

/** The project's two texts and "Copy for your AI", over the text of the Model and Screens sides; `.arch` opens beside its drawing, with what there is to check in it (spec 091 M08, FR-025). */
export function TextFiles({ p, v }: { p: ProjectTab; v: ModelView }) {
  if (!p.on) return <CopyButton p={p} v={v} className="mb-2 self-start" />;
  const base = fileBase(p.record.name);
  const checks = p.opened?.diagnostics.filter((d) => d.severity !== "info" && d.rule !== "model").length ?? 0;
  const look = "h-8 min-w-0 rounded-xl font-mono text-xs";
  return (
    <div className="mb-2 flex flex-wrap gap-1">
      <div role="group" aria-label="Text" className="flex min-w-0 flex-wrap gap-1">
        <Button size="sm" className={look} aria-pressed>
          <span className="truncate">{base}.dsl</span>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={look}
          aria-pressed={false}
          onClick={() => v.showSide("architecture", true)}
        >
          <span className="truncate">{base}.arch</span>
          {checks > 0 && <span className="ml-1.5 shrink-0 font-sans font-semibold">{checks} to check</span>}
        </Button>
      </div>
      <CopyButton p={p} v={v} className="ml-auto" />
    </div>
  );
}
