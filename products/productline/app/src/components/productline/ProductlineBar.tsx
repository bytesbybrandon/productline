import { useState } from "react";
import { FileDown, FileText, Import } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectFiles } from "@/hooks/use-project-files";
import type { ProjectTab } from "@/hooks/use-project";
import { ProjectBar } from "./ProjectBar";

/**
 * The design saved in archline's app, while there is one to bring in (spec 069 FR-038). It is asked once, as the menu opens,
 * so that the item is there from the first moment and never moves the entries below it.
 */
function ArchlineItem({ offer, onSelect }: { offer: () => string | null; onSelect: () => void }) {
  const [name] = useState(offer);
  if (name === null) return null;
  return (
    <DropdownMenuItem onSelect={onSelect} className="rounded-lg">
      <Import className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">Bring in {name} from archline</span>
    </DropdownMenuItem>
  );
}

/** The project bar with the menu items that only productline has: a project's two kinds of files, and archline's design (spec 099). */
export function ProductlineBar({ p, v, files, tight }: { p: ProjectTab; v: ModelView; files: ProjectFiles; tight?: "sm" }) {
  return (
    <ProjectBar
      p={p}
      v={v}
      files={files}
      tight={tight}
      downloads={
        <>
          <DropdownMenuItem onSelect={files.projectFile} className="rounded-lg">
            <FileDown className="mr-2 h-4 w-4" aria-hidden="true" /> Download project file
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={files.textFiles} className="rounded-lg">
            <FileText className="mr-2 h-4 w-4" aria-hidden="true" /> Download text files
          </DropdownMenuItem>
        </>
      }
      more={<ArchlineItem offer={p.archlineOffer} onSelect={files.bringIn} />}
    />
  );
}
