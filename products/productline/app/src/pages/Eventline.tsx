import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { FileText } from "lucide-react";
import { AppToaster } from "@/components/AppToaster";
import { Practice } from "@/components/eventline/Practice";
import { FileParts } from "@/components/productline/FileParts";
import { ProjectBar } from "@/components/productline/ProjectBar";
import { TextPage } from "@/components/productline/TextPage";
import { ModelPage } from "@/components/model/ModelPage";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useModelView } from "@/hooks/use-model-view";
import { useProject } from "@/hooks/use-project";
import { useProjectFiles } from "@/hooks/use-project-files";
import { APP } from "@/lib/words";
import "@/styles/productline.css";
import "@/styles/eventline.css";

/** Undo does not change a model that is not in sight. */
const nothing = () => {};

/**
 * eventline's app: productline's Model side with nothing of the other two, and practice (spec 099).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the Model page
 * - Cyclomatic Complexity (CC): 5 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e-eventline practice.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 5.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Eventline = () => {
  const p = useProject();
  const v = useModelView(p);
  const files = useProjectFiles(p);
  // The list of prompts takes the page's place until something opens, which has a serial of its own.
  const [listAt, setListAt] = useState<number | null>(null);
  const list = listAt === p.serial;
  const name = list ? "Practice" : p.record.name;
  useEffect(() => {
    document.title = `${name} - ${APP}`;
  }, [name]);
  const onList = () => {
    p.onScreen(); // what is typed is saved first
    setListAt(p.serial);
  };
  const onBack = () => {
    flushSync(() => setListAt(null));
    document.getElementById("model")?.focus();
  };
  const waiting = !list && p.waiting && (
    <div role="status" className="rounded-xl border border-primary/30 bg-accent/50 px-3 py-2 text-sm text-accent-foreground" data-testid="attempt-waits">
      <p>Your practice attempt {p.waiting.name} is not finished.</p>
      <Button size="sm" className="mt-2 rounded-xl" onClick={() => p.pick(p.waiting!.id)}>
        Open it
      </Button>
    </div>
  );
  const download = (
    <DropdownMenuItem onSelect={files.textFiles} className="rounded-lg">
      <FileText className="mr-2 h-4 w-4" aria-hidden="true" /> Download model
    </DropdownMenuItem>
  );
  return (
    <>
      <AppToaster />
      <TextPage p={list ? { ...p, canUndo: false, canRedo: false, undo: nothing, redo: nothing } : p} files={files} notices={waiting} bar={<ProjectBar p={p} v={v} files={files} downloads={download} practice={onList} />}>
        {(textless) =>
          list || p.record.practice ? (
            <Practice key={p.serial} p={p} v={v} textless={textless} list={list} onList={onList} onBack={onBack} />
          ) : (
            <ModelPage key={p.serial} p={p} v={v} textless={textless} />
          )
        }
      </TextPage>
      <FileParts files={files} screens={false} />
    </>
  );
};

export default Eventline;
