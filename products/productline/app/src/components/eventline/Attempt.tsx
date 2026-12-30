import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog, type ConfirmRequest } from "@/components/archline/ConfirmDialog";
import { ModelPage } from "@/components/model/ModelPage";
import { CopyButton } from "@/components/productline/CopyForAi";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAttempt, type Attempt as Held } from "@/hooks/use-attempt";
import { useModelView, type ModelView } from "@/hooks/use-model-view";
import type { ProjectTab } from "@/hooks/use-project";
import type { Shown } from "@/lib/model/contexts-view";
import { statusOf } from "@/lib/model/status";
import { dayOf, loadReference, met, timeLeft, timeUsed } from "@/lib/practice";
import { reportError } from "@/lib/report-error";
import { focusOn, giveUpRequest } from "./ask";
import "./practice.css";

const NOTES_MS = 500;
const GONE = "The prompt for this attempt is no longer available.";

/** The bar above an attempt: the prompt, its time and what can be done with it. */
function Bar({ a, name, onList, onCopy }: { a: Held; name: string; onList: () => void; onCopy: () => void }) {
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { practice, prompt } = a;
  const done = practice.status === "finished";
  const time = done ? `Finished: ${dayOf(practice)}, ${timeUsed(practice, prompt)} used` : prompt ? timeLeft(practice, prompt) : `${timeUsed(practice)} used`;
  const finish = () =>
    setConfirm({
      title: "Finish this attempt?",
      description: "The model can no longer be changed, and you can compare it with the reference.",
      confirmLabel: "Finish",
      onConfirm: a.finish,
    });
  return (
    <div className="pr-bar" data-testid="practice-bar">
      <h1 ref={title} tabIndex={-1} className="font-semibold">
        Practice: {prompt?.title ?? name}
      </h1>
      <p data-testid="practice-time" className={prompt && !done && practice.elapsedSeconds >= prompt.minutes * 60 ? "font-semibold" : undefined}>
        {practice.status === "paused" && "Paused, "}
        {practice.status === "paused" ? time.toLowerCase() : time}
      </p>
      <p role="status" className="sr-only">
        {a.said}
      </p>
      {!a.deleted && (
        <div className="pr-does">
          {done ? (
            <>
              <Button variant="outline" size="sm" onClick={onList}>
                All prompts
              </Button>
              <Button size="sm" onClick={onCopy}>
                Continue in a copy
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={a.running ? a.pause : a.goOn}>
                {a.running ? "Pause" : "Go on"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirm(giveUpRequest(name, a.giveUp))}>
                Give up
              </Button>
              <Button size="sm" onClick={finish}>
                Finish
              </Button>
            </>
          )}
        </div>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} onCloseAutoFocus={done ? focusOn(title) : undefined} />
    </div>
  );
}

/** What to model, above the text while the clock runs; folded at first where the drawing and the text share the height. */
function Brief({ a }: { a: Held }) {
  const [start] = useState(() => window.innerWidth >= 900);
  return (
    <details className="pr-over text-sm" open={start || undefined}>
      <summary>What to model</summary>
      {a.prompt ? (
        <>
          <p>{a.prompt.scenario}</p>
          <ul className="pr-reqs">
            {a.prompt.requirements.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ul>
        </>
      ) : (
        <p>{GONE}</p>
      )}
    </details>
  );
}

/** The notes, saved while they are typed. */
function Notes({ a }: { a: Held }) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [state, setState] = useState("");
  const save = () => {
    if (typed === null) return;
    const saved = a.review({ notes: typed }, "The notes were not saved");
    if (saved) setTyped(null);
    setState(saved ? "Saved" : "Not saved");
  };
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    if (typed === null) return;
    const timer = setTimeout(() => latest.current(), NOTES_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  // Also when the page closes or another model opens.
  useEffect(() => {
    const flush = () => latest.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  return (
    <div className="mt-3">
      <div className="flex justify-between">
        <label htmlFor={id} className="font-semibold">
          Notes
        </label>
        <span role="status" className="text-xs text-muted-foreground">
          {typed === null || state === "Not saved" ? state : "Saving"}
        </span>
      </div>
      <Textarea id={id} rows={3} className="mt-1 bg-background" value={typed ?? a.practice.notes} onChange={(e) => setTyped(e.target.value)} />
    </div>
  );
}

/** The person's own judgement of a finished attempt: which requirements it covers, and notes. */
function Review({ a }: { a: Held }) {
  const { prompt, practice } = a;
  const tick = (id: string, on: boolean) =>
    a.review((q) => ({ ...q, covered: on ? [...q.covered.filter((x) => x !== id), id] : q.covered.filter((x) => x !== id) }), "The tick was not saved");
  return (
    <details className="pr-over pr-review text-sm" open>
      <summary>{prompt ? `Requirements you covered: ${met(practice, prompt)} of ${prompt.requirements.length}` : "Your review"}</summary>
      {prompt ? (
        <ul className="pr-ticks">
          {prompt.requirements.map((r) => (
            <li key={r.id}>
              <label>
                <input type="checkbox" checked={practice.covered.includes(r.id)} onChange={(e) => tick(r.id, e.target.checked)} />
                <span>{r.text}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p>{GONE}</p>
      )}
      <Notes a={a} />
    </details>
  );
}

/** The reference in the place of the person's model, with every tool of the page but writing. */
function Reference({ p, v, text, ...slots }: { p: ProjectTab; v: ModelView; text: string; titled: boolean; textless: boolean; overText: ReactNode; overDrawing: ReactNode }) {
  const status = useMemo(() => statusOf(text, p.parse), [text, p.parse]);
  const [part, setPart] = useState<Shown>();
  const own: ProjectTab = {
    ...p,
    record: { ...p.record, text },
    readOnly: true,
    status,
    names: status.model,
    namesText: text,
    part,
    opensAt: { diagram: v.diagram },
    switched: false,
    setLook: (look) => {
      if ("part" in look) setPart(look.part);
      if (look.profile) p.setLook({ profile: look.profile });
    },
  };
  return <ModelPage p={own} v={useModelView(own)} {...slots} />;
}

/**
 * A practice attempt: the model's page with a bar above it and, once it is finished, its review beside a reference model (spec 099, practice).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(R) per render apart from the Model page, where R = requirements
 * - Cyclomatic Complexity (CC): 9 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e-eventline practice.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: the reference, while the attempt is open
 */
export function Attempt({ p, v, textless, onList }: { p: ProjectTab; v: ModelView; textless: boolean; onList: () => void }) {
  const a = useAttempt(p);
  const { prompt } = a;
  const done = a.practice.status === "finished";
  const [reference, setReference] = useState<string | null>(null);
  const [shows, setShows] = useState<"mine" | "loading" | "failed" | "reference">("mine");
  const pressed = useRef<HTMLButtonElement>(null);
  const compared = done && shows === "reference" && reference !== null;
  // The two pages are apart, so the switch that takes the place of the pressed one takes its focus too.
  const was = useRef(compared);
  useEffect(() => {
    if (was.current !== compared) pressed.current?.focus();
    was.current = compared;
  }, [compared]);
  const showReference = async () => {
    if (reference !== null) return setShows("reference");
    setShows("loading");
    try {
      setReference(await loadReference(prompt!));
      setShows("reference");
    } catch (error) {
      reportError(error, "the reference couldn't be loaded");
      setShows("failed");
    }
  };
  const slots = {
    titled: true,
    textless,
    overText: done ? <Review a={a} /> : <Brief a={a} />,
    overDrawing: done && prompt && (
      <div>
        <div role="group" aria-label="Which model is shown" className="flex gap-1.5">
          <Button ref={compared ? undefined : pressed} variant="outline" size="sm" aria-pressed={!compared} onClick={() => setShows("mine")}>
            Your model
          </Button>
          <Button ref={compared ? pressed : undefined} variant="outline" size="sm" aria-pressed={compared} onClick={() => void showReference()}>
            Reference
          </Button>
        </div>
        <p role="status" className="text-sm">
          {shows === "loading" && "Loading the reference."}
          {shows === "failed" && "The reference did not load. Check the connection and press Reference again."}
        </p>
      </div>
    ),
  };
  return (
    <>
      <Bar a={a} name={p.record.name} onList={onList} onCopy={() => p.addProjects([{ name: "", text: p.record.text }])} />
      {compared ? <Reference p={p} v={v} text={reference} {...slots} /> : <ModelPage p={p} v={v} {...slots} overText={<>{slots.overText}<CopyButton p={p} v={v} className="mb-2 self-start" /></>} />}
    </>
  );
}
