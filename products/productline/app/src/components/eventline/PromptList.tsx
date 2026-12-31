import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { ConfirmDialog, type ConfirmRequest } from "@/components/archline/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useAttempts } from "@/hooks/use-attempt";
import type { ProjectTab } from "@/hooks/use-project";
import { focusText } from "@/lib/focus-text";
import { dayOf, met, promptOf, prompts, timeLeft, timeUsed } from "@/lib/practice";
import { focusOn, giveUpRequest } from "./ask";
import "./practice.css";

/**
 * Practice's page: the prompts, each open in its place with its finished attempts, and the attempt that is not finished (spec 099, practice PR-001).
 *
 * # Performance & Risk Budget
 * - Tier: P2 (app view)
 * - Complexity: O(P) where P = saved models
 * - Cyclomatic Complexity (CC): 6 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's TSX; e2e-eventline practice.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 6.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function PromptList({ p, onBack }: { p: ProjectTab; onBack: () => void }) {
  const a = useAttempts(p);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const open = a.unfinished;
  const openPrompt = open && promptOf(open.practice!);
  // The prompt of the attempt that the person comes from is open.
  const from = p.record.practice?.promptId;
  const back = () => {
    flushSync(onBack);
    focusText();
  };
  return (
    <section id="model" tabIndex={-1} aria-labelledby="practice-title" className="pr-page">
      <div className="pr-list">
        <Button variant="ghost" size="sm" className="pr-back" onClick={back} title={`Back to ${p.record.name}`}>
          <ArrowLeft className="mr-1.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Back to {p.record.name}</span>
        </Button>
        <h1 id="practice-title" ref={title} tabIndex={-1} className="text-2xl font-bold tracking-tight">
          Practice
        </h1>
        <p className="mt-1 text-muted-foreground">Pick a prompt, model it against the clock, then compare with a reference model.</p>
        {open && (
          <div className="pr-open" data-testid="unfinished">
            <p>
              <strong>{open.name}</strong> is not finished{openPrompt && `: ${timeLeft(open.practice!, openPrompt).toLowerCase()}`}.
            </p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => a.goOn(open.id)}>
                Go on
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirm(giveUpRequest(open.name, () => a.giveUp(open.id)))}>
                Give up
              </Button>
            </div>
          </div>
        )}
        <div className="pr-prompts">
          {prompts.map((prompt) => {
            const past = a.finished(prompt);
            return (
              <details key={prompt.id} name="prompt" open={prompt.id === from || undefined}>
                <summary>
                  <h2>{prompt.title}</h2>
                  <span className="text-sm text-muted-foreground">
                    {prompt.minutes} minutes{past.length > 0 && `, ${past.length} finished ${past.length === 1 ? "attempt" : "attempts"}`}
                  </span>
                </summary>
                <p>{prompt.scenario}</p>
                <h3>What to model</h3>
                <ul className="pr-reqs">
                  {prompt.requirements.map((r) => (
                    <li key={r.id}>{r.text}</li>
                  ))}
                </ul>
                {past.length > 0 && (
                  <>
                    <h3>Past attempts</h3>
                    <ul>
                      {past.map((m) => (
                        <li key={m.id}>
                          <button type="button" className="pr-past" onClick={() => p.pick(m.id)}>
                            {dayOf(m.practice)}, {timeUsed(m.practice, prompt)}, {met(m.practice, prompt)} of {prompt.requirements.length} requirements ticked
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {/* It stays reachable while it is off, so that its reason can be read. */}
                <Button className="mt-4" aria-disabled={!!open || undefined} aria-describedby={open ? `why-${prompt.id}` : undefined} onClick={() => !open && a.start(prompt)}>
                  Start
                </Button>
                {open && (
                  <p id={`why-${prompt.id}`} className="mt-2 text-sm text-muted-foreground">
                    Finish or give up {open.name} first.
                  </p>
                )}
              </details>
            );
          })}
        </div>
      </div>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} onCloseAutoFocus={open ? undefined : focusOn(title)} />
    </section>
  );
}
