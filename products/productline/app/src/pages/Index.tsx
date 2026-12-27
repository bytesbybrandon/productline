import { useRef, useState } from "react";
import { ClashDialog, OtherCopy } from "@/components/archline/TwoTabs";
import { Workspace, type WorkspaceProps } from "@/components/archline/Workspace";
import { useArchlineDocument } from "@/hooks/use-archline-document";

type OnNotice = Parameters<WorkspaceProps["useDocument"]>[0];

/**
 * archline's workspace page: the workspace on the document archline saves in browser storage, and what it asks when two tabs clash.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 2 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e two-tabs.spec.ts reaches both; target >= 70%
 * - CRAP Score: 2.0 at full coverage; threshold <= 25
 * - Caching: none
 */
const Index = () => {
  // The workspace shows the notices, so it hands its function over while it renders.
  const notify = useRef<OnNotice>(() => {});
  const d = useArchlineDocument((n) => notify.current(n));
  const [hidden, setHidden] = useState<string | null>(null);
  return (
    <>
      <Workspace
        useDocument={(onNotice) => {
          notify.current = onNotice;
          return d;
        }}
        documentActions
        canvasNotice={d.other !== null && d.other !== hidden && <OtherCopy onDownload={d.downloadOther} onHide={() => setHidden(d.other)} />}
      />
      <ClashDialog d={d} />
    </>
  );
};

export default Index;
