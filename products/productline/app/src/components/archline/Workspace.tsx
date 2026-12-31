import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { Boxes, Database, FileCode2, FileText, Gauge, LayoutGrid, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SkipLink } from "@/components/SkipLink";
import { AppToaster } from "@/components/AppToaster";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppHeader } from "@/components/archline/AppHeader";
import { ArchPanel, type ArchFrame } from "@/components/archline/ArchPanel";
import { CanvasHeader } from "@/components/archline/CanvasHeader";
import { ConfirmDialog, type ConfirmRequest } from "@/components/archline/ConfirmDialog";
import { DataPanel } from "@/components/archline/DataPanel";
import { DiagramCanvas } from "@/components/archline/DiagramCanvas";
import { ImportPanel } from "@/components/archline/ImportPanel";
import { LoadPanel } from "@/components/archline/LoadPanel";
import { MetricsPanel } from "@/components/archline/MetricsPanel";
import { ServicesPanel } from "@/components/archline/ServicesPanel";
import { ServiceScaling } from "@/components/archline/ServiceScaling";
import { ShareDialog, type ShareState } from "@/components/archline/ShareDialog";
import { SideDrawer } from "@/components/archline/SideDrawer";
import { Timeline } from "@/components/archline/Timeline";
import { TracePanel } from "@/components/archline/TracePanel";
import { WorkflowsPanel } from "@/components/archline/WorkflowsPanel";
import { useAnimatePreference } from "@/hooks/use-animate-preference";
import { useEngine } from "@/hooks/use-engine";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTraced, type ChosenName } from "@/hooks/use-traced";
import { behind, useWorkspaceSays } from "@/hooks/use-workspace-says";
import {
  changeTitle,
  styleLabel,
  archReferences,
  clearPositions,
  decodeDocument,
  importEventline,
  movePosition,
  withModel,
  type ArchDocument,
  type Archline,
  type ImportedDraft,
  type Mode,
  type Persistence,
  type Topology,
  type Point,
  type Result,
  type Share,
  type Metrics,
  type View,
} from "@/lib/archline";
import type { Notice } from "@/lib/notice";
import { inShort } from "@/lib/in-short";
import { keepFocus } from "@/lib/keep-focus";
import { reportError } from "@/lib/report-error";
import { trafficOf } from "@/lib/traffic";

// A tab whose text box fills the panel; it still scrolls when the panel is too low.
const FILL_TAB = "mt-0 min-h-full flex-col p-4 data-[state=active]:flex";

// The two texts a design is made of, then the tabs that write the second one.
const LEFT_TABS = [
  { value: "model", label: "Model", icon: FileText },
  { value: "arch", label: "Arch", icon: FileCode2 },
  { value: "load", label: "Load", icon: Gauge },
  { value: "services", label: "Services", icon: Boxes },
  { value: "data", label: "Data", icon: Database },
];

// A bar beside the content, or a row of words above it on a phone; the classes below draw it, and this says it to the arrow keys and screen readers.
const useTabsDirection = () => (useIsMobile() ? "horizontal" : "vertical");

const hasContent = (d: ArchDocument) =>
  Boolean(d.draft) ||
  Object.keys(d.positions).length > 0 ||
  d.groupings.length > 0 ||
  d.stores.length > 0 ||
  d.operations.lines.length > 0 ||
  Boolean(d.tenancy || d.deadLetter || d.target || d.zones || d.operations.fallback) ||
  d.undos.length > 0 ||
  [d.scaling, d.compute, d.primaries, d.caches, d.cdn, d.workflows].some((choices) => Object.keys(choices).length > 0);

// These redraw most of the design, so highlighting what they added would light up nearly everything.
const REDRAWS = ["style", "persistence", "topology"].map((axis) => `architecture-${axis}-changed`);

// Every control that writes in the `.arch` text goes through the engine. While the text has an error the engine works on an
// older one, so each of them gives the reason instead (spec 091 FR-003). These three write nothing in it, or replace all of it.
const WRITES_NO_TEXT: PropertyKey[] = ["initialState", "importDraft", "updateModel"];
const refusing = (engine: Archline, problem: string) =>
  new Proxy(engine, {
    get: (target, key) =>
      WRITES_NO_TEXT.includes(key)
        ? Reflect.get(target, key)
        : () => ({ ok: false, error: { message: `Nothing changed. Correct the architecture text first: ${inShort(problem)}` } }),
  });

const latestChange = (d: ArchDocument) => d.history[d.history.length - 1];

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

// What the workspace edits: a document with its undo list, saved somewhere by the page that wires it.
export interface DocumentController {
  doc: ArchDocument;
  view: View;
  stats: Metrics;
  /** `whole` when another document takes this one's place, with whatever is in the text box. */
  commit: (next: ArchDocument, whole?: boolean) => void;
  /** The `.arch` text in the box, which the document follows after a pause (spec 091 FR-001). */
  archText: string;
  /** Why the document is behind that text, with the line, or null. */
  archProblem: string | null;
  /** That text is saved nowhere while it has an error: archline's document cannot hold it. */
  archUnsaved?: boolean;
  typeArch: (text: string) => void;
  /** The box was left: the document takes the last key at once. */
  leaveArch: () => void;
  /** archline's model text, which is followed as the `.arch` text is (spec 091 FR-006); productline's page has its own editor. */
  model?: { text: string; problem: string | null; type: (text: string) => void; leave: () => void };
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  storageOk: boolean;
  /** archline's file and link actions; productline's build has neither (spec 071 FR-050). */
  exportDocument?: () => void;
  shareLinkFor?: (doc: ArchDocument) => { url: string; limit: number };
}

/** Says that the drawing shows an older text, and why (spec 091 FR-002). Nobody hears it while typing; the live region says it once the text rests (#496). */
const Behind = ({ text, problem }: { text: "architecture" | "model"; problem?: string | null }) =>
  problem && (
    <div className="px-4 pt-3">
      <p className="rounded-xl border border-primary/30 bg-accent/50 px-3 py-2 text-sm text-accent-foreground" data-testid={text === "model" ? "model-refused" : "arch-refused"}>
        {behind(text)}
        <span className="mt-1 block font-mono text-xs">{inShort(problem)}</span>
      </p>
    </div>
  );

export interface WorkspaceProps {
  /** The hook that holds the document; the page passes the same one on every render. */
  useDocument: (onNotice: (n: Notice) => void) => DocumentController;
  /** The Model tab's content; without it the tab is archline's own box for the model's text. */
  modelPanel?: ReactNode;
  /** archline's header items: Reset, Open JSON, Export JSON, Share and the docs. */
  documentActions?: boolean;
  /** "Copy for your AI", over archline's own text box and in its menu on a phone (spec 100). */
  onCopyForAi?: () => void;
  /** The logo link's name and the wordmark. */
  homeLabel?: string;
  wordmark?: [string, string];
  /** Shown above the canvas, such as "Behind the model". */
  canvasNotice?: ReactNode;
  /** A row under the header, over the full width. */
  underHeader?: ReactNode;
  /** The header's project name, saved state and projects menu, right after the logo (spec 074 FR-008). */
  projectBar?: ReactNode;
  /** The chosen name of the page; without it the workspace keeps its own. */
  chosen?: ChosenName;
  archFrame?: ArchFrame;
  /** Whether the left panel is open at first, else it is from 1024 px; and what the person made of it since. */
  leftOpens?: boolean;
  onLeft?: (open: boolean) => void;
  /** The left tab in front at first, with the focus. */
  opensOn?: "arch";
  /** A line of the `.arch` text to open the Arch tab at and select, and that it was. */
  selectsLine?: number | null;
  onSelected?: () => void;
  /** Shown under the canvas. */
  underCanvas?: ReactNode;
  /** The only part of the design to draw, placed by itself and fixed; the tabs and the numbers stay about the whole design (spec 091 FR-029 to FR-032). */
  part?: { name: string; view: View };
  /** Shown in place of the canvas. */
  overview?: ReactNode;
}

type Part = Pick<WorkspaceProps, "part">;
const AUTOMATIC = {};
/** The canvas with the whole design or the part of it, whose nodes stay where the automatic layout puts them. */
const Canvas = ({ part, overview, ...canvas }: ComponentProps<typeof DiagramCanvas> & Pick<WorkspaceProps, "part" | "overview">) => {
  if (overview) return <div className="flex h-full p-4">{overview}</div>;
  return part ? <DiagramCanvas key={part.name} {...canvas} positions={AUTOMATIC} onMoveNode={undefined} /> : <DiagramCanvas key="" {...canvas} />;
};
/** What the canvas shows, while there is one. */
const Header = ({ overview, ...header }: ComponentProps<typeof CanvasHeader> & Pick<WorkspaceProps, "overview">) => !overview && <CanvasHeader {...header} />;
/** What moves the nodes, or where they can be moved. */
const Moves = ({ part, children }: Part & { children: ReactNode }) => (part ? <p className="px-2 text-xs">Choose Everything to move the parts.</p> : children);
const drawnOf = ({ part }: Part, view: View) => part?.view ?? view;
/** Says in a tab that it is not only about the drawn part. */
const Whole = ({ part }: Part) => part && <p className="mb-4 text-xs text-muted-foreground">About the whole design, not only {part.name}.</p>;

/** The line of the architecture text to open: the page's, or the one Trace gives as the reason of a box. */
function useShownLine(asked: number | null | undefined, onSelected: (() => void) | undefined, open: () => void) {
  const [own, setOwn] = useState<number | null>(null);
  const line = asked || own;
  useEffect(() => {
    if (line) open();
    // Once for each line asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line]);
  const done = () => {
    setOwn(null);
    onSelected?.();
  };
  return { line, show: setOwn, done };
}

/**
 * archline's workspace: the drawers, the canvas and every action on the document the page hands it (spec 071 research R3).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render apart from the view's own work
 * - Cyclomatic Complexity (CC): counted with the actions below, unchanged from src/pages/Index.tsx; target <= 15 each
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; the e2e suites cover it; target >= 70%
 * - CRAP Score: not measured; threshold <= 25
 * - Caching: none
 */
const WorkspaceBody = ({ useDocument, modelPanel, documentActions, onCopyForAi, homeLabel, wordmark, canvasNotice, underHeader, projectBar, chosen, archFrame, leftOpens, onLeft, opensOn, selectsLine, onSelected, underCanvas, part, overview }: WorkspaceProps) => {
  const engine = useEngine();
  const onNotice = useCallback((n: Notice) => {
    if (n.tone === "error") toast.error(n.message, { duration: 10000 });
    else toast(n.message);
  }, []);

  const { doc, view, stats, commit: save, archText, archProblem, archUnsaved, typeArch, leaveArch, model, undo, redo, canUndo, canRedo, storageOk, exportDocument, shareLinkFor } = useDocument(onNotice);
  const drawn = drawnOf({ part }, view);
  const archline = useMemo(() => (archProblem ? refusing(engine, archProblem) : engine), [engine, archProblem]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<string | null>(null);
  const [selectedWorkflow, setSelectedWorkflow] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(() => leftOpens ?? window.innerWidth >= 1024);
  const turnLeft = (open: boolean) => {
    setLeftOpen(open);
    onLeft?.(open);
  };
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth >= 1280);
  const [leftTab, setLeftTab] = useState<string>(() => opensOn ?? "model");
  const tabsDirection = useTabsDirection();
  const [rightTab, setRightTab] = useState("trace");
  const [focus, setFocus] = useState(false);
  const [fitSignal, setFitSignal] = useState(0);
  const [snap, setSnap] = useState(true);
  const [animate, setAnimate] = useAnimatePreference();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [share, setShare] = useState<ShareState>(null);
  const jsonInput = useRef<HTMLInputElement>(null);

  const shown = useShownLine(selectsLine, onSelected, () => {
    setLeftOpen(true);
    setLeftTab("arch");
    // On a small screen one drawer covers the other.
    if (window.innerWidth < 1024) setRightOpen(false);
  });

  // Drop selections that no longer exist after undo, reset or import.
  useEffect(() => {
    if (selectedNodeId && !drawn.nodes.some((n) => n.id === selectedNodeId)) setSelectedNodeId(null);
    if (selectedEntry && !view.timeline.some((t) => t.id === selectedEntry)) setSelectedEntry(null);
    if (selectedWorkflow && !view.workflows.some((w) => w.name === selectedWorkflow)) setSelectedWorkflow(null);
  }, [view, drawn, selectedNodeId, selectedEntry, selectedWorkflow]);

  const { selectedRef, tracedIds, reveal, clearRef, traceRef, pressRefs } = useTraced(drawn, selectedNodeId, setSelectedNodeId, selectedWorkflow, chosen);

  const { announcement, announce, press, hush, letGo, modelTyped, archRests } = useWorkspaceSays({ model, archProblem, drawn, selectedNodeId, selectedRef, lit: tracedIds.size });

  const entry = view.timeline.find((t) => t.id === selectedEntry);
  // What the entry added or changed that is still in the diagram.
  const addedIds = useMemo(() => {
    const touched = new Set(entry && [...entry.changes.nodesAdded, ...entry.changes.nodesChanged].map((n) => n.id));
    return new Set(drawn.nodes.filter((n) => touched.has(n.id)).map((n) => n.id));
  }, [drawn, entry]);
  const addedGroups = useMemo(() => new Set(entry?.changes.groupsAdded ?? []), [entry]);

  const clearSelection = useCallback(() => {
    setSelectedNodeId(null);
    clearRef();
    setSelectedEntry(null);
    setSelectedWorkflow(null);
  }, [clearRef]);

  // Its button, the banner and the box's details go away with the selection.
  const putAway = useCallback(
    () => {
      hush();
      keepFocus(clearSelection, `[data-listed="${CSS.escape(selectedNodeId ?? "")}"]`, "#diagram-region");
    },
    [hush, clearSelection, selectedNodeId],
  );

  // Saves a change. One that added something is highlighted, unless the user is tracing something else.
  const commit = (next: ArchDocument, whole = false) => {
    save(next, whole);
    const latest = latestChange(next);
    if (!latest || latest.id === latestChange(doc)?.id) return;
    const highlight = latest.changes.nodesAdded.length > 0 && !REDRAWS.includes(latest.name) && !selectedRef && !selectedWorkflow;
    setSelectedEntry(highlight ? latest.id : null);
  };

  const replaceDocument = (next: ArchDocument, message = "") => {
    commit(next, true);
    clearSelection();
    setFitSignal((s) => s + 1);
    announce(message);
  };

  const confirmIfContent = (request: ConfirmRequest) => (hasContent(doc) || archProblem || model?.problem ? setConfirm(request) : request.onConfirm());

  // ---- Actions ----

  const changeMode = (mode: Mode) => {
    const r = archline.changeStyle(doc, mode);
    if (!r.ok) return toast.error(r.error.message);
    commit(r.value);
    announce(`Style changed to ${styleLabel(r.value)}.`);
  };

  const changePersistence = (persistence: Persistence) => {
    const r = archline.changePersistence(doc, persistence);
    if (!r.ok) return toast.error(r.error.message);
    commit(r.value);
    announce(`Style changed to ${styleLabel(r.value)}.`);
  };

  const changeTopology = (topology: Topology) => {
    const r = archline.changeTopology(doc, topology);
    if (!r.ok) return toast.error(r.error.message);
    commit(r.value);
    announce(`Style changed to ${styleLabel(r.value)}.`);
  };

  const groupServices = (grouping: { label: string; services: string[]; share: Share }) => {
    const r = archline.groupServices(doc, grouping);
    if (r.ok) {
      commit(r.value);
      announce(`Grouped ${grouping.services.length} services as ${grouping.label.trim()}.`);
    }
    return r;
  };

  const ungroupServices = (groupId: string) => {
    const r = archline.ungroupServices(doc, groupId);
    if (!r.ok) return toast.error(r.error.message);
    commit(r.value);
    announce("Grouping removed. Those services have their own stores again.");
  };

  // Commits an accepted change and announces it; a rejected one shows why. Returns whether it was accepted.
  const commitResult = (r: Result<ArchDocument>, message: string) => {
    if (!r.ok) {
      toast.error(r.error!.message);
      return false;
    }
    commit(r.value!);
    announce(message);
    return true;
  };

  const serviceName = (key: string) => view.compute.find((c) => c.id === key)?.name ?? key;

  const scaleService = (service: string, instances: number) => {
    const r = archline.scaleService(doc, { service, instances });
    if (!r.ok) return toast.error(r.error!.message);
    commit(r.value!);
    announce(`${serviceName(service)} runs ${instances} instance${instances === 1 ? "" : "s"}, whatever the load.`);
  };

  const resetServiceScale = (service: string) => {
    const r = archline.resetServiceScale(doc, service);
    if (!r.ok) return toast.error(r.error!.message);
    commit(r.value!);
    announce(`${serviceName(service)} follows its load again.`);
  };

  const requestReset = () =>
    setConfirm({
      title: "Reset to the baseline?",
      description:
        "This discards the imported model, manual positions, the timeline and the choices made in the Load, Services and Data tabs, and returns to the default event-driven, event-sourced, monolith style. You can undo this.",
      confirmLabel: "Reset",
      onConfirm: () => replaceDocument(archline.initialState(), "Reset to the baseline."),
    });

  const typeModel = (text: string) => {
    modelTyped(text);
    model!.type(text);
  };
  // An example or a file takes the place of the model's text (spec 091 FR-008).
  const loadModel = (text: string, name: string) => {
    const r = importEventline(text, name);
    const load = (make: (imported: ImportedDraft) => Result<ArchDocument>) => () => {
      // A text with an error goes in the box, where its line is named.
      if (!r.ok) return typeModel(text);
      const next = make(r.value);
      if (!next.ok) return toast.error(next.error.message);
      replaceDocument(next.value);
      toast.success(`Loaded ${name}`);
      if (window.innerWidth < 1024) setLeftOpen(false);
    };
    const keep = load((imported) => withModel(archline, doc, imported));
    if (!doc.draft && !model!.problem) return keep();
    setConfirm({
      title: "Replace the model's text?",
      description:
        "Keep the architecture: positions, the timeline and the choices made in the Load, Services and Data tabs stay. Start again: they are cleared. You can undo either.",
      confirmLabel: "Keep the architecture",
      onConfirm: keep,
      other: { label: "Start again", onConfirm: load((imported) => archline.importDraft(doc, imported)) },
    });
  };

  const openJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      reportError(error, "a JSON file couldn't be read");
      return onNotice({ tone: "error", message: `Couldn't read ${file.name}. Nothing changed.` });
    }
    const r = decodeDocument(text);
    if (!r.ok) return onNotice({ tone: "error", message: `Couldn't open ${file.name}: ${r.error.message}. Nothing changed.` });
    confirmIfContent({
      title: "Replace the current document?",
      description: `Opening ${file.name} replaces the current model, architecture text and positions. You can undo this.`,
      confirmLabel: "Open",
      onConfirm: () => {
        replaceDocument(r.value);
        toast.success(`Opened ${file.name}`);
      },
    });
  };

  const exportJson = () => {
    exportDocument?.();
    announce("Exported the document as JSON.");
  };

  const shareLink = async () => {
    if (!shareLinkFor) return;
    const { url, limit } = shareLinkFor(doc);
    if (url.length > limit) {
      setShare({ kind: "too-long", length: url.length, limit });
      announce("The share link would be too long. Export JSON instead.");
      return;
    }
    if (!navigator.clipboard?.writeText) return setShare({ kind: "manual-copy", url });
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Share link copied");
    } catch (error) {
      reportError(error, "the share link couldn't be copied");
      setShare({ kind: "manual-copy", url });
    }
  };

  const moveNode = (id: string, p: Point) => {
    hush();
    commit(movePosition(doc, id, p));
  };

  const autoLayout = () => {
    if (Object.keys(doc.positions).length) commit(clearPositions(doc));
    setFitSignal((s) => s + 1);
    announce("Auto-layout applied; manual positions cleared.");
  };

  const selectNode = (id: string | null) => {
    setSelectedNodeId(id);
    if (id) {
      setRightTab("trace");
      setRightOpen(true);
    }
  };

  // A press on a part also chooses a name it stands for (spec 091 FR-014), so pressing it again goes to the next name.
  const pressNode = (id: string) => {
    press();
    if (!pressRefs(id)) return selectNode(id === selectedNodeId ? null : id);
    selectNode(id);
    setSelectedEntry(null);
    setSelectedWorkflow(null);
  };

  const selectRef = (ref: string | null) => {
    press();
    traceRef(ref);
    setSelectedWorkflow(null);
    if (ref) setSelectedEntry(null);
  };

  const selectEntry = (id: string | null) => {
    setSelectedEntry(id);
    setSelectedWorkflow(null);
    if (id) clearRef();
  };

  const highlightWorkflow = (name: string | null) => {
    clearSelection();
    setSelectedWorkflow(name);
    if (name) announce(`Highlighted the workflow ${name}.`);
  };

  const toggleFocus = useCallback(() => {
    keepFocus(() => {
      setFocus((f) => !f);
      setFitSignal((s) => s + 1);
    }, '[aria-label="Focus mode (presentation)"]', '[aria-label="Document menu"]');
  }, []);

  // The time the diagram follows the text is measured in productline's build from this mark (spec 071 SC-001, research R8).
  useEffect(() => {
    if (import.meta.env.MODE === "productline") performance.mark("pl:drawn");
  }, [view]);

  // ---- Keyboard shortcuts ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !isTyping(e.target)) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
        if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); return; }
      }
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) {
        if (focus) toggleFocus();
        else putAway();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, focus, toggleFocus, putAway]);

  const highlight = entry
    ? {
        tone: "added" as const,
        text: addedIds.size || addedGroups.size ? `Changed by: ${changeTitle(entry.name)}` : `Nothing to highlight: ${changeTitle(entry.name)}`,
      }
    : selectedRef
      ? { tone: "trace" as const, text: `Stands for ${selectedRef}` }
      : selectedWorkflow
        ? { tone: "trace" as const, text: `Workflow ${selectedWorkflow}` }
        : null;

  const canvasControls = (
    <>
      <div className="flex items-center gap-2 rounded-xl px-2">
        <Switch id="animate-toggle" checked={animate} onCheckedChange={setAnimate} />
        <Label htmlFor="animate-toggle" className="cursor-pointer text-xs">
          Animate
        </Label>
      </div>
      <Moves part={part}>
      <div className="flex items-center gap-2 rounded-xl px-2">
        <Switch id="snap-toggle" checked={snap} onCheckedChange={setSnap} />
        <Label htmlFor="snap-toggle" className="cursor-pointer text-xs">
          Snap
        </Label>
      </div>
      <Button variant="ghost" size="sm" className="h-8 rounded-xl text-xs [@media(pointer:coarse)]:h-11" onClick={autoLayout}>
        <LayoutGrid className="mr-1.5 h-3.5 w-3.5" />
        Auto-layout
      </Button>
      </Moves>
    </>
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background">
      <SkipLink target="diagram-region">Skip to diagram</SkipLink>
      {!focus && (
        <>
          <AppHeader
            mode={doc.mode}
            onModeChange={changeMode}
            persistence={doc.persistence}
            onPersistenceChange={changePersistence}
            topology={doc.topology}
            onTopologyChange={changeTopology}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            onReset={documentActions ? requestReset : undefined}
            onExport={documentActions ? exportJson : undefined}
            onImportFile={documentActions ? () => jsonInput.current?.click() : undefined}
            onShare={documentActions ? shareLink : undefined}
            onCopyForAi={onCopyForAi}
            docs={documentActions}
            homeLabel={homeLabel}
            wordmark={wordmark}
            onFocus={toggleFocus}
            leftOpen={leftOpen}
            rightOpen={rightOpen}
            onToggleLeft={() => turnLeft(!leftOpen)}
            onToggleRight={() => setRightOpen((o) => !o)}
            storageOk={storageOk}
            projectBar={projectBar}
          />
          {underHeader}
        </>
      )}

      <main className="relative flex min-h-0 flex-1">
        <h1 className="sr-only">Architecture</h1>
        <SideDrawer side="left" label="Model and design" open={leftOpen && !focus} onClose={() => keepFocus(() => turnLeft(false), '[aria-label="Show design panel"]')}>
          <Tabs value={leftTab} onValueChange={setLeftTab} orientation={tabsDirection} className="flex min-h-0 flex-1 flex-col md:flex-row">
            <TabsList className="ml-4 mr-12 mt-3 flex h-auto shrink-0 justify-between rounded-none border-b bg-transparent p-0 md:m-0 md:w-tab-bar md:flex-col md:justify-start md:gap-2 md:overflow-y-auto md:[scrollbar-width:none] md:border-b-0 md:border-r md:px-1 md:py-3">
              {LEFT_TABS.map(({ value, label, icon: Icon }) => (
                <TabsTrigger key={value} value={value} autoFocus={value === opensOn} className="h-9 rounded-none border-b-2 border-transparent px-0.5 py-0 transition-colors data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none md:h-12 md:w-full md:shrink-0 md:flex-col md:gap-1 md:!border-b-0 md:border-l-4 md:pl-0 md:text-xs">
                  <Icon className="hidden h-4 w-4 md:block" aria-hidden="true" />
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
            {/* Under the close button while the panel has one. */}
            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto md:max-lg:mt-10">
              <TabsContent value="model" className={FILL_TAB}>
                {modelPanel ?? (model && <ImportPanel {...model} type={typeModel} current={doc.draft?.source ?? null} onLoad={loadModel} onCopyForAi={onCopyForAi} />)}
              </TabsContent>
              <TabsContent value="load" className="mt-0 p-4">
                <Whole part={part} />
                <LoadPanel
                  doc={doc}
                  view={view}
                  onTarget={(target) => {
                    const r = archline.setTarget(doc, target);
                    if (r.ok) commitResult(r, r.value!.target ? `The availability target is ${r.value!.target}%.` : "Removed the availability target.");
                    return r;
                  }}
                  onZones={(zones) => {
                    const r = archline.setZones(doc, zones ? Number(zones) : null);
                    if (r.ok) commitResult(r, zones ? `The design runs in ${zones} zones.` : "Removed the number of zones.");
                    return r;
                  }}
                  onResponseTime={(slo) => {
                    const r = archline.setResponseTime(doc, slo);
                    if (r.ok) commitResult(r, slo ? `The response time is ${slo}.` : "Removed the response time.");
                    return r;
                  }}
                  onDefault={(scale) => {
                    const r = archline.setDefaultLoad(doc, scale);
                    if (r.ok) commitResult(r, scale ? `The default load is ${scale}.` : "Removed the default load.");
                    return r;
                  }}
                  onOperation={(operation) => {
                    const r = archline.setOperation(doc, operation);
                    if (r.ok) commitResult(r, `Changed the load of ${operation.operation}.`);
                    return r;
                  }}
                  onFailure={(failure) => {
                    const r = archline.setFailure(doc, failure);
                    if (r.ok) commitResult(r, `Changed what happens when ${failure.operation} fails.`);
                    return r;
                  }}
                  onDeadLetter={(after) => {
                    const r = archline.setDeadLetter(doc, after ? Number(after) : null);
                    if (r.ok) commitResult(r, after ? `Messages go to a dead-letter queue after ${after} tries.` : "Removed the dead-letter queue.");
                    return r;
                  }}
                />
              </TabsContent>
              <TabsContent value="arch" className={FILL_TAB}>
                <ArchPanel
                  doc={doc}
                  text={archText}
                  frame={archFrame}
                  unsaved={archUnsaved}
                  onType={(text) => {
                    setSelectedEntry(null);
                    typeArch(text);
                  }}
                  onLeave={leaveArch}
                  onRest={archRests}
                  selectsLine={shown.line}
                  onSelected={shown.done}
                />
              </TabsContent>
              <TabsContent value="services" className="mt-0 space-y-6 p-4">
                <Whole part={part} />
                <ServicesPanel doc={doc} onGroup={groupServices} onUngroup={ungroupServices} />
                <WorkflowsPanel
                  view={view}
                  commands={archReferences(doc.draft).commands.map((c) => c.name)}
                  highlighted={selectedWorkflow}
                  onHighlight={highlightWorkflow}
                  onStyle={(workflow, style) => commitResult(archline.setWorkflow(doc, { workflow, style }), `${workflow} is ${style}.`)}
                  onUndo={(command, by) => commitResult(archline.setUndo(doc, { command, by }), `Changed what undoes ${command}.`)}
                />
                <ServiceScaling
                  view={view}
                  onScale={scaleService}
                  onReset={resetServiceScale}
                  onRuntime={(c, on) => commitResult(archline.setRuntime(doc, { target: c.key, on }), `${c.name} runs on ${on}.`)}
                />
              </TabsContent>
              <TabsContent value="data" className="mt-0 p-4">
                <Whole part={part} />
                <DataPanel
                  doc={doc}
                  view={view}
                  onCreateStore={(store) => {
                    const r = archline.setStore(doc, store);
                    if (r.ok) commitResult(r, `Created the store ${store.label.trim()}.`);
                    return r;
                  }}
                  onChangeStore={(store) => commitResult(archline.setStore(doc, store), `Changed the store ${store.label}.`)}
                  onRemoveStore={(store) => commitResult(archline.removeStore(doc, store.id), `Removed the store ${store.label}.`)}
                  onChangePrimary={(name, primary) => commitResult(archline.setPrimary(doc, primary), `Changed ${name}.`)}
                  onChangeCache={(cache) => commitResult(archline.setCache(doc, cache), "Changed the cache.")}
                  onChangeCdn={(readModel, on, ttl) => commitResult(archline.setCdn(doc, { readModel, on, ttl }), on ? "Changed the CDN." : "Removed it from the CDN.")}
                  onChangeTenancy={(tenancy) => {
                    const r = archline.setTenancy(doc, tenancy);
                    if (r.ok) commitResult(r, tenancy.model ? `Tenancy is ${tenancy.model} by ${tenancy.field}.` : "The design has one tenant.");
                    return r;
                  }}
                />
              </TabsContent>
            </div>
          </Tabs>
        </SideDrawer>

        <section id="diagram-region" aria-label="Architecture" className="flex min-w-0 flex-1 flex-col outline-none" tabIndex={-1}>
          {!focus && canvasNotice}
          <Behind text="model" problem={model?.problem} />
        <Behind text="architecture" problem={archProblem} />
          {!focus && (
            <Header
              overview={overview}
              view={drawn}
              selectedRef={selectedRef}
              highlight={highlight}
              onSelectRef={selectRef}
              onClearHighlight={putAway}
              addedGroups={addedGroups}
            />
          )}
          {focus && (
            <div className="flex items-start justify-between gap-3 p-3">
              <div className="rounded-2xl border bg-card/95 px-4 py-2 shadow-sm">
                <p className="font-mono text-sm font-semibold">{view.sources[0]?.name ?? "baseline"}</p>
                <p className="text-xs text-muted-foreground">
                  {styleLabel(doc)} · {stats.traffic} · {stats.availability}% ·{" "}
                  {stats.components} components{stats.zones ? ` · ${stats.zones} zones` : ""}
                </p>
              </div>
              <Button onClick={toggleFocus} className="rounded-xl shadow-md" autoFocus>
                <Minimize2 className="mr-1.5 h-4 w-4" />
                Exit focus <span className="ml-1.5 hidden font-mono text-xs opacity-80 sm:inline">Esc</span>
              </Button>
            </div>
          )}
          <div className="relative min-h-0 flex-1">
            <Canvas
              part={part}
              overview={overview}
              view={drawn}
              positions={doc.positions}
              selectedNodeId={selectedNodeId}
              tracedIds={tracedIds}
              addedIds={addedIds}
              snap={snap}
              traffic={animate ? trafficOf(view, stats) : null}
              fitSignal={fitSignal}
              controls={canvasControls}
              reveal={reveal}
              onSelectNode={pressNode}
              onMoveNode={moveNode}
              onLetGo={letGo}
            />
          </div>
          <div hidden={focus}>{underCanvas}</div>
        </section>

        <SideDrawer side="right" label="Trace, timeline and metrics" open={rightOpen && !focus} onClose={() => keepFocus(() => setRightOpen(false), '[aria-label="Show trace panel"]')}>
          <Tabs value={rightTab} onValueChange={setRightTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-4 mt-3 grid h-10 grid-cols-3 rounded-xl lg:mr-4 mr-12">
              <TabsTrigger value="trace" className="rounded-lg">Trace</TabsTrigger>
              <TabsTrigger value="timeline" className="rounded-lg">Timeline</TabsTrigger>
              <TabsTrigger value="metrics" className="rounded-lg">Metrics</TabsTrigger>
            </TabsList>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <TabsContent value="trace" className="mt-0 p-4">
                <TracePanel
                  view={drawn}
                  selectedNodeId={selectedNodeId}
                  selectedRef={selectedRef}
                  tracedIds={tracedIds}
                  addedIds={addedIds}
                  onSelectNode={(id) => pressNode(id ?? selectedNodeId!)}
                  onSelectRef={selectRef}
                  onClear={putAway}
                  onSelectLine={shown.show}
                  linked={!archProblem}
                />
              </TabsContent>
              <TabsContent value="timeline" className="mt-0 p-4">
                <Whole part={part} />
                <Timeline timeline={view.timeline} sources={view.sources} selectedId={selectedEntry} onSelect={selectEntry} />
              </TabsContent>
              <TabsContent value="metrics" className="mt-0 p-4">
                <Whole part={part} />
                <MetricsPanel stats={stats} />
              </TabsContent>
            </div>
          </Tabs>
        </SideDrawer>
      </main>

      {documentActions && (
        <input
          ref={jsonInput}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={openJsonFile}
          data-testid="json-file-input"
        />
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
      {documentActions && <ShareDialog state={share} onClose={() => setShare(null)} onExport={exportJson} />}
      <div aria-live="polite" role="status" className="sr-only" data-testid="announcer">
        {announcement}
      </div>
    </div>
  );
};

/**
 * The workspace with its toasts and tooltips, which load with it and not with the landing page or the docs (#276).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view, as site/)
 * - Complexity: O(1) per render
 * - Cyclomatic Complexity (CC): 3 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; each build takes one branch; target >= 70%
 * - CRAP Score: 3.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export const Workspace = ({ ownMessages = true, ...props }: WorkspaceProps & { /** Off for a page that shows the messages itself. */ ownMessages?: boolean }) => (
  <TooltipProvider>
    <Toaster />
    {ownMessages && <AppToaster />}
    <WorkspaceBody {...props} />
  </TooltipProvider>
);
