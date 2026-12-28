import { toast } from "sonner";
import type { Stage } from "@/components/productline/OnScreens";
import { useChosen, type Chosen } from "@/hooks/use-chosen";
import { useEngine } from "@/hooks/use-engine";
import { later } from "@/hooks/use-later";
import { panelFocus, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import { project, readModelsOf, type ArchDocument, type Result } from "@/lib/archline";
import { inShort } from "@/lib/in-short";
import { isCached, partsFor, readModelNamed, toggleCache, without } from "@/lib/model/architecture-says";
import type { Drawable } from "@/lib/model/board-view";
import type { LostLine } from "@/lib/model/lost-lines";
import { factsOf } from "@/lib/model/name-facts";

// What the panel's parts say about the chosen name, and their corrections (spec 091 FR-021 to FR-023), loaded after the page.

interface Props { p: ProjectTab; v: ModelView }

// frontline's engine, only while Screens is on and only for a name that can be on a screen (spec 091 FR-035).
const useOnScreens = later(() => import("@/components/productline/OnScreens"), "the engine that finds a name's screen couldn't be loaded");

const plain = (name: string) => name.replace(/\(.*/, "");
export const Names = ({ names }: { names: string[] }) => names.map((n, i) => <span key={n}>{i ? ", " : ""}<code>{n}</code></span>);

/**
 * What the model says about the chosen name (spec 078 FR-044).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(S) per render while open, where S = statements
 * - Cyclomatic Complexity (CC): 7, and at most 9 in the other parts, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e contexts.spec.ts and sides-panel.spec.ts reach each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function ModelSays({ p, v, open }: Props & { open: boolean }) {
  const chosen = useChosen(p, v);
  if (!chosen.label) return null;
  const name = plain(chosen.label);
  const line = chosen.lit[0];
  // Of two contexts with one name the engine writes Context.name.
  const facts = open ? factsOf(p.names as Drawable, name.split(".").pop()!, chosen.boxes.find((b) => b.id === chosen.id)?.lines[0]?.[0]) : [];
  return (
    <>
      <p><code className="font-semibold">{name}</code></p>
      <p data-testid="facts">
        {line && `Line ${line}. `}
        {facts.map(([words, names]) => <span key={words}>{words}{names.length > 0 && " "}<Names names={names} />{". "}</span>)}
        {!facts.length && "The model says nothing more about it."}
      </p>
    </>
  );
}

/** The parts of the drawing that stand for the chosen name, and its cache when it is a read model. */
function InDesign({ p, chosen, write, fixed }: { p: ProjectTab; chosen: Chosen; write: Write; fixed: boolean }) {
  const engine = useEngine();
  if (!chosen.label || !p.doc || !p.view) return null;
  const parts = partsFor(p.view, chosen.names);
  const readModel = chosen.id!.startsWith("view:") ? readModelNamed(readModelsOf(p.doc.draft), chosen.names) : undefined;
  return (
    <>
      <p>{parts.length ? `In this design it is part of: ${parts.join(", ")}.` : "It has no part in this design."}</p>
      {readModel && !fixed && (
        <button type="button" className="sp-do" onClick={() => write((doc) => toggleCache(engine, project, doc, readModel))}>
          {isCached(p.doc, p.view, readModel) ? "Remove the cache" : "Cache it for 5 minutes"}
        </button>
      )}
    </>
  );
}
type Write = (make: (doc: ArchDocument) => Result<ArchDocument>) => boolean;

/** Architecture's part: what stands for the name, and the lines of `.arch` that name something gone, whatever name is chosen. */
export function ArchitectureSays({ p, v, lost, fixed }: Props & { lost: LostLine[]; fixed: boolean }) {
  const engine = useEngine();
  const chosen = useChosen(p, v);
  // While the text has an error the document is an older one, and writing it would lose what was typed (FR-003).
  const write: Write = (make) => {
    const r = p.archProblem ? { ok: false as const, error: { message: `Nothing changed. Correct the architecture text first: ${inShort(p.archProblem)}` } } : make(p.doc!);
    if (r.ok) p.commit(r.value!);
    else toast.error(r.error!.message, { duration: 10000 });
    return r.ok;
  };
  const remove = (at: LostLine) => {
    if (write((doc) => engine.editArch(doc, without(doc.arch, at)))) panelFocus.asked = "architecture";
  };
  return (
    <>
      <InDesign p={p} chosen={chosen} write={write} fixed={fixed} />
      {lost.map((at) => {
        const [does, act] = /^cache\b/.test(at.text) ? ["remove it", () => remove(at)] as const : ["change it", () => v.showSide("architecture", true, at.line)] as const;
        return (
          <p key={at.line} className="sp-lost" data-testid="lost-line">
            <code>{at.text}</code> names something the model doesn't have now.
            {!fixed && <> It is kept until you <button type="button" className="sp-link" aria-label={`${does}: ${at.text}`} onClick={act}>{does}</button>.</>}
          </p>
        );
      })}
    </>
  );
}

/** Screens' part: where people see the name. */
export function ScreensSay({ p, v, stage, onMissing }: Props & { stage?: Stage; onMissing: (n: number) => void }) {
  const chosen = useChosen(p, v);
  if (!chosen.label) return null;
  const line = /^(cmd|view):/.test(chosen.id!) ? chosen.boxes.find((b) => b.id === chosen.id)?.lines[0]?.[0] : undefined;
  return line ? <Finds p={p} v={v} line={line} stage={stage} onMissing={onMissing} /> : <p>It is on no screen, and it needs none.</p>;
}

function Finds(props: React.ComponentProps<typeof import("@/components/productline/OnScreens").OnScreens>) {
  const [engine, retry] = useOnScreens();
  if (typeof engine === "object") return <engine.OnScreens {...props} />;
  if (engine === "waiting") return <p>Looking for its screen.</p>;
  return <p role="alert">Its screen could not be looked up. <button type="button" className="sp-link" onClick={retry}>Try again</button></p>;
}
