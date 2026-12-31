import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { useProjectCopy } from "@/hooks/use-project-copy";
import { cn } from "@/lib/utils";

/** The button over the text, from 768 pixels up; below that the menu has it (spec 100 FR-001). */
export function CopyButton({ p, v, className }: { p: ProjectTab; v: ModelView; className?: string }) {
  const copy = useProjectCopy(p, v);
  if (!copy) return null;
  return (
    <>
      <Button size="sm" variant="outline" className={cn("h-8 rounded-xl text-xs max-md:hidden", className)} onClick={copy.ask}>
        <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Copy for your AI
      </Button>
      {copy.dialog}
    </>
  );
}
