import { ModelPage } from "@/components/model/ModelPage";
import { Button } from "@/components/ui/button";
import { later } from "@/hooks/use-later";
import type { ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";

const useParts = later(() => import("./practice-parts"), "practice couldn't be loaded");

/** Practice's list or the attempt that is open, once their code is there; without it an attempt is still a model (spec 099, practice PR-012). */
export function Practice({ list, onList, onBack, ...page }: { p: ProjectTab; v: ModelView; textless: boolean; list: boolean; onList: () => void; onBack: () => void }) {
  const [parts, retry] = useParts();
  if (typeof parts === "object") return list ? <parts.PromptList p={page.p} onBack={onBack} /> : <parts.Attempt {...page} onList={onList} />;
  const failed = parts !== "waiting";
  return (
    <>
      <div role="status" className="p-4 text-sm">
        {failed ? "Practice did not load. " : "Loading practice."}
        {failed && (
          <Button size="sm" onClick={retry}>
            Try again
          </Button>
        )}
      </div>
      {failed && !list && <ModelPage {...page} />}
    </>
  );
}
