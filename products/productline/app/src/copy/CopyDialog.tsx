import { useEffect, useMemo, useRef, useState } from "react";
import { copyApp } from "@/copy/app";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { reportError } from "@/lib/report-error";
import type { Gathered, Source, Tell } from "./source";
import { ABOUT, TASKS, type Task } from "./tasks";
import { copyText, countsOf, notRun, SIDES } from "./text";

const { app, guideIs, look } = copyApp;
const NOWHERE = "Nothing is sent anywhere.";
const RETURNS: Task[] = ["change", "notes"];
const listed = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]);

/** What is in the copy, and how large it is. */
function inCopy(s: Source, got: Gathered, text: string): string {
  const counts = countsOf(got);
  const written = s.model.trim() !== "";
  const parts = [written && "your model", s.architecture && "the architecture text", s.tokens && "the tokens file", written && `what the checks found (${counts || "nothing"})`, guideIs];
  return `In the copy: ${listed(parts.filter((x) => !!x) as string[])}. It has ${text.length.toLocaleString("en")} characters.`;
}

/** Where the answer goes, for the tasks that give a text back. */
function pasteBack(task: Task, s: Source, got: Gathered): string {
  if (!RETURNS.includes(task)) return "";
  if (got.context) return ` When it gives you the changed context, paste that over the context ${got.context.name} here, and the checks run again.`;
  return ` When it gives you the ${s.model.trim() ? "changed text, paste that over your model" : "model, paste it"} here, and the checks run${s.model.trim() ? " again" : ""}.`;
}

/** What the person has to know of this copy: one context alone, or a part that is missing. */
function Notes({ s, got, task }: { s: Source; got: Gathered; task: Task }) {
  const missing = notRun(got.findings);
  return (
    <>
      {got.context && (
        <p>
          <strong className="font-semibold">Only the context {got.context.name} is copied</strong>, with the names it uses from others.
          {RETURNS.includes(task) && " Paste what comes back over that context."}
        </p>
      )}
      {s.context && !got.context && <p>The context {s.context} cannot be cut out of the text by itself, so the whole model is copied.</p>}
      {missing.length > 0 && <p>The checks of {listed(missing.map((side) => SIDES[side]))} could not be run, so their findings are not in the copy.</p>}
    </>
  );
}

/**
 * "Copy for your AI" (spec 100): what to ask, what is in the copy, and Copy. When the browser does not let the page copy, the text to copy by hand.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press)
 * - Complexity: O(T) per choice where T = the copied text; the engines' checks once
 * - Cyclomatic Complexity (CC): at most 10, measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e copy-for-ai.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 10.0 at full coverage; threshold <= 25
 * - Caching: the copied text, on the choice
 */
export function CopyDialog({ source, from, onClose, tell }: { source: Source; from: HTMLElement | null; onClose: () => void; tell: Tell }) {
  const written = source.model.trim() !== "";
  const [task, setTask] = useState<Task>(written ? "change" : "notes");
  const [got, setGot] = useState<Gathered | null>(null);
  const [byHand, setByHand] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let left = false;
    void copyApp.gather(source).then((g) => !left && setGot(g));
    return () => {
      left = true;
    };
  }, [source]);
  const text = useMemo(() => got && copyText({ ...source, ...got, context: got.context, app, task }), [source, got, task]);
  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      reportError(error, "the text for an AI couldn't be copied");
      return setByHand(true);
    }
    onClose();
    tell("Copied for your AI.", `Paste it into the AI you use.${pasteBack(task, source, got!)}`);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn("max-h-[100dvh] overflow-y-auto", look.box)}
        data-testid="copy-dialog"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          first.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          from?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Copy for your AI</DialogTitle>
          <DialogDescription>
            {byHand
              ? `The browser did not let the page copy, so copy it yourself. ${NOWHERE}`
              : `Choose what to ask, copy it, and paste it into the AI you use. ${NOWHERE} The AI you paste it into can then read your model.`}
          </DialogDescription>
        </DialogHeader>
        {byHand ? (
          <textarea
            readOnly
            autoFocus
            value={text!}
            aria-label="The text to copy"
            onFocus={(e) => e.currentTarget.select()}
            className="h-52 w-full resize-none border border-input bg-background p-3 font-mono text-xs leading-normal"
          />
        ) : (
          <>
            <fieldset className="min-w-0">
              <legend className="sr-only">What to ask</legend>
              {TASKS.map(({ id, name }) => (
                <label key={id} className={cn("flex items-start gap-3 py-2 text-left", !written && id !== "notes" ? "opacity-60" : "cursor-pointer")}>
                  <input
                    ref={id === task ? first : undefined}
                    type="radio"
                    name="copy-task"
                    checked={id === task}
                    disabled={!written && id !== "notes"}
                    onChange={() => setTask(id)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-current"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{name}</span>
                    <span className="block text-xs text-muted-foreground">{ABOUT[id][app]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div role="status" className="space-y-1 text-left text-xs">
              {!written && <p>Write a model first to choose one of the others.</p>}
              {got && <Notes s={source} got={got} task={task} />}
              <p className="text-muted-foreground">{text ? inCopy(source, got!, text) : "Putting the copy together."}</p>
            </div>
          </>
        )}
        <DialogFooter className="gap-2 sm:space-x-0">
          {byHand ? (
            <button type="button" className={look.main} onClick={onClose}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className={look.other} onClick={onClose}>
                Close
              </button>
              <button type="button" className={look.main} aria-disabled={!text} onClick={() => void copy()}>
                Copy
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
