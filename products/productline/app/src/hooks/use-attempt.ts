import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { reasonOf, type ProjectTab } from "@/hooks/use-project";
import { projectStore } from "@/lib/project-store";
import { promptOf, rules, type Practice, type Prompt } from "@/lib/practice";

const FIVE_MINUTES = 300;
const READ_MS = 10_000;
// The attempt that this page started or went on with, whose clock is not stopped as one that was left running.
let goingOn: string | null = null;

/** The saved attempts, and what the list of prompts does with them (spec 099, practice). */
export function useAttempts(p: ProjectTab) {
  const saved = projectStore.list().filter((m) => m.practice);
  const failed = (what: string, why: string) => void toast.error(`${what}: ${why}.`, { duration: READ_MS });
  return {
    unfinished: saved.find((m) => m.practice!.status !== "finished"),
    finished: (prompt: Prompt) => rules.historyFor(saved, prompt.id),
    start: (prompt: Prompt) => {
      const r = projectStore.create({ name: `${prompt.title} practice`, text: "", practice: rules.startAttempt(prompt.id, Date.now()) });
      if (!r.ok) return failed("The attempt did not start", reasonOf(r));
      goingOn = r.record.id;
      // What is on screen stays when it could not be saved, and says so.
      if (!p.pick(goingOn)) projectStore.remove(goingOn);
    },
    goOn: (id: string) => {
      if (!p.pick(id)) return;
      goingOn = id;
      const r = p.practise(id, (q) => rules.resume(q, Date.now()));
      if (!r.ok) failed("The clock did not start", reasonOf(r));
    },
    giveUp: (id: string) => {
      const r = p.practise(id, () => null, true);
      if (!r.ok) failed("The attempt was not given up", reasonOf(r));
    },
  };
}

const ELSEWHERE = { running: "Another tab went on with this attempt.", paused: "Another tab paused this attempt.", finished: "Another tab finished this attempt." };

/**
 * The attempt on screen: its clock by practice.js's rules, what changes it, and what is said about it (spec 099, practice PR-002 to PR-009).
 * Every change starts from the stored attempt, so another tab's is kept, and leaving the attempt pauses it.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (once a second while the clock runs)
 * - Complexity: O(1) per second; a save every 5 seconds writes the record
 * - Cyclomatic Complexity (CC): 7 counted by hand; target <= 15
 * - Branch Coverage: not measured by node --test, which does not run the app's hooks; e2e-eventline practice.spec.ts reaches each branch; target >= 70%
 * - CRAP Score: 7.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function useAttempt(p: ProjectTab) {
  const id = p.record.id!;
  const practice = p.record.practice as Practice;
  const prompt = promptOf(practice);
  const { practise } = p;
  const deleted = p.notice?.kind === "deleted";
  const running = practice.status === "running" && !deleted;
  const [now, setNow] = useState(Date.now);
  const [said, setSaid] = useState("");
  // The time that could not be saved: the clock goes on without storage.
  const ahead = useRef<Practice | null>(null);
  const [mine] = useState(() => ({ status: practice.status, gaveUp: false, warned: false }));
  const held = ahead.current ?? practice;
  const shown = running ? rules.tick(held, now) : held;

  /** Saves a change of the attempt; `what` is said when it was not saved, else a lost tick is said once. */
  const save = (change: (q: Practice) => Practice | null, what?: string) => {
    const r = practise(id, (q) => change(q.status === "running" ? (ahead.current ?? q) : q), !!what);
    if (r.ok) {
      ahead.current = null;
      mine.warned = false;
      if (r.record.practice) mine.status = r.record.practice.status;
    } else if (what) toast.error(`${what}: ${reasonOf(r)}.`, { duration: READ_MS });
    else if (r.reason === "storage" && !mine.warned) {
      mine.warned = true;
      toast.error("The time of this attempt is not saved: browser storage is full or blocked. The clock goes on.", { duration: READ_MS });
    }
    return r.ok;
  };
  const latest = useRef({ save, practice });
  useEffect(() => {
    latest.current = { save, practice };
  });

  const { status } = practice;
  // Before the next effect, whose own change is not another tab's.
  useEffect(() => {
    if (mine.status !== status) toast(ELSEWHERE[status], { duration: READ_MS });
    mine.status = status;
  }, [mine, status]);

  useEffect(() => {
    // One that ran when its page closed, or runs in another tab.
    if (goingOn !== id) latest.current.save(rules.reopen);
    goingOn = null;
    return () => {
      const r = practise(id, (q) => rules.pause(q, Date.now()));
      if (!r.ok && r.reason === "practice" && !mine.gaveUp) toast("Another tab gave this attempt up. It is an ordinary model now.", { duration: READ_MS });
    };
  }, [id, mine, practise]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const at = Date.now();
      if (!latest.current.save((q) => rules.tick(q, at))) ahead.current = rules.tick(ahead.current ?? latest.current.practice, at);
    };
    const timer = setInterval(() => {
      const last = (ahead.current ?? latest.current.practice).lastTickAt ?? 0;
      // A hidden tab saves nothing, so its time does not count (practice.js).
      if (!document.hidden && Date.now() - last >= rules.TICK_MS) tick();
      setNow(Date.now());
    }, 1000);
    const onHide = () => document.hidden && tick();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [running]);

  // Said when the clock crosses them, and not every second.
  const time = prompt && rules.remaining(shown, prompt.minutes);
  const left = time ? (time.overtime ? -time.seconds - 1 : time.seconds) : null;
  const before = useRef(left);
  useEffect(() => {
    if (left === null || before.current === null || !running) return;
    if (before.current > 0 && left <= 0) setSaid("Time is up. The clock now counts the time over.");
    else if (before.current > FIVE_MINUTES && left <= FIVE_MINUTES) setSaid("5 minutes left.");
    before.current = left;
  }, [left, running]);

  return {
    prompt,
    practice: shown,
    running,
    deleted,
    said,
    pause: () => save((q) => rules.pause(q, Date.now()), "The clock was not paused") && setSaid("The clock is paused."),
    goOn: () => save((q) => rules.resume(q, Date.now()), "The clock did not start") && setSaid("The clock runs."),
    finish: () => save((q) => rules.finish(q, Date.now()), "The attempt was not finished") && setSaid("The attempt is finished."),
    giveUp: () => {
      mine.gaveUp = true;
      mine.gaveUp = save(() => null, "The attempt was not given up");
    },
    review: (change: Partial<Pick<Practice, "covered" | "notes">> | ((q: Practice) => Practice), what: string) => save((q) => (typeof change === "function" ? change(q) : { ...q, ...change }), what),
  };
}
export type Attempt = ReturnType<typeof useAttempt>;
