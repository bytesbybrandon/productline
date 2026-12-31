import { useContext, useRef, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { Ask, useProjectCopy } from "@/hooks/use-project-copy";
import { cn } from "@/lib/utils";

/** Holds the dialog of "Use your AI" above the sides: a side whose code arrives replaces what stood there, and a pasted answer must outlive that. */
export function UseYourAi({ p, v, children }: { p: ProjectTab; v: ModelView; children: ReactNode }) {
  const copy = useProjectCopy(p, v);
  const askedFor = useRef(p.serial);
  const ask = () => {
    askedFor.current = p.serial;
    copy?.ask();
  };
  return (
    <Ask.Provider value={copy && ask}>
      {children}
      {/* An answer belongs to the project it was asked for. */}
      {askedFor.current === p.serial && copy?.dialog}
    </Ask.Provider>
  );
}

/** The button over the text, from 768 pixels up; below that the menu has it (spec 100 FR-001). */
export function CopyButton({ className }: { className?: string }) {
  const ask = useContext(Ask);
  if (!ask) return null;
  return (
    <Button size="sm" variant="outline" data-use-ai className={cn("h-8 rounded-xl text-xs max-md:hidden", className)} onClick={ask}>
      <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Use your AI
    </Button>
  );
}
