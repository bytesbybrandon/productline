import { useEffect, useState, type ReactNode } from "react";
import { AppToaster } from "@/components/AppToaster";
import { ArchitecturePage } from "@/components/productline/ArchitecturePage";
import { FileParts } from "@/components/productline/FileParts";
import { ProductlineBar } from "@/components/productline/ProductlineBar";
import { Unreadable } from "@/components/productline/ProjectNotices";
import { ScreensPage } from "@/components/productline/ScreensPage";
import { SidesPanel } from "@/components/productline/SidesPanel";
import { SideSwitch } from "@/components/productline/SideSwitch";
import { TextFiles } from "@/components/productline/TextFiles";
import { UseYourAi } from "@/components/productline/CopyForAi";
import { TextPage } from "@/components/productline/TextPage";
import { ModelPage } from "@/components/model/ModelPage";
import { useArchitecture } from "@/hooks/use-architecture";
import { useModelView, type ModelView } from "@/hooks/use-model-view";
import { useProjectFiles, type ProjectFiles } from "@/hooks/use-project-files";
import { useProject, type ProjectTab } from "@/hooks/use-project";
import { APP } from "@/lib/words";
import "@/styles/productline.css";

/** The Model's side and the Screens side (spec 078 D6, spec 086). */
function TextSide({ p, v, files }: { p: ProjectTab; v: ModelView; files: ProjectFiles }) {
  const [full, setFull] = useState(false);
  return (
    <TextPage p={p} files={files} full={full} bar={<ProductlineBar p={p} v={v} files={files} />} notices={<Unreadable p={p} />}>
      {(textless, onHide) =>
        v.side === "screens" ? (
          <ScreensPage key={p.serial} p={p} v={v} textless={textless} onHide={onHide} takeTokens={files.takeTokens} full={full} onFull={setFull} />
        ) : (
          <ModelPage
            key={p.serial}
            p={p}
            v={v}
            textless={textless}
            overText={<TextFiles p={p} v={v} />}
            sideSwitch={<SideSwitch v={v} />}
            underDrawing={<SidesPanel p={p} v={v} />}
          />
        )
      }
    </TextPage>
  );
}

/**
 * productline's page: the Model's side or Screens', or Architecture's, archline's workspace with the Model as its first tab
 * (spec 071 FR-022, spec 078 D5).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the views
 * - Cyclomatic Complexity (CC): 3 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e layout.spec.ts and too-large.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Project = () => {
  const p = useProject();
  const v = useModelView(p);
  const files = useProjectFiles(p);
  // The first press on Architecture should not wait for its code. Safari has no idle callback.
  useEffect(() => void (window.requestIdleCallback ?? setTimeout)(useArchitecture.ahead), []);
  // FR-017: the tab's title names the open project.
  const name = p.record.name;
  useEffect(() => {
    document.title = `${name} - ${APP}`;
  }, [name]);
  // Beside the sides, because opening files can change the side, and a message with an Undo outlives that.
  const page = (side: ReactNode) => (
    <UseYourAi p={p} v={v}>
      <AppToaster />
      {side}
      <FileParts files={files} screens={v.side === "screens"} />
    </UseYourAi>
  );
  if (v.side !== "architecture" || p.large) return page(<TextSide p={p} v={v} files={files} />);
  return page(<ArchitecturePage p={p} v={v} files={files} />);
};

export default Project;
