import { useEffect } from "react";
import { FileText } from "lucide-react";
import { AppToaster } from "@/components/AppToaster";
import { FileParts } from "@/components/productline/FileParts";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { TextPage } from "@/components/productline/TextPage";
import { ModelPage } from "@/components/model/ModelPage";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useModelView } from "@/hooks/use-model-view";
import { useProject } from "@/hooks/use-project";
import { useProjectFiles } from "@/hooks/use-project-files";
import { APP } from "@/lib/words";
import "@/styles/productline.css";
import "@/styles/eventline.css";

/**
 * eventline's app: productline's Model side with nothing of the other two (spec 099).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the Model page
 * - Cyclomatic Complexity (CC): 1 counted by hand; target <= 15
 * - Branch Coverage: 100% (no branches); not measured by node --test, which does not run the app's TSX; target >= 70%
 * - CRAP Score: 1.0; threshold <= 25
 * - Caching: none
 */
const Eventline = () => {
  const p = useProject();
  const v = useModelView(p);
  const files = useProjectFiles(p);
  const name = p.record.name;
  useEffect(() => {
    document.title = `${name} - ${APP}`;
  }, [name]);
  const download = (
    <DropdownMenuItem onSelect={files.textFiles} className="rounded-lg">
      <FileText className="mr-2 h-4 w-4" aria-hidden="true" /> Download model
    </DropdownMenuItem>
  );
  return (
    <>
      <AppToaster />
      <TextPage p={p} files={files} bar={<ProjectBar p={p} v={v} files={files} downloads={download} />}>
        {(textless) => <ModelPage key={p.serial} p={p} v={v} textless={textless} />}
      </TextPage>
      <FileParts files={files} screens={false} />
    </>
  );
};

export default Eventline;
