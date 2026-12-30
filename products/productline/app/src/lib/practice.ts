import rules, { type Practice, type Prompt } from "eventline-app/practice";
import prompts from "eventline-app/prompts";

// The only file that imports eventline's practice: its timer's rules, its prompts and the models they are compared with (spec 099, practice PR-013).
export type { Practice, Prompt };
export { rules, prompts };
export const promptOf = ({ promptId }: Practice) => prompts.find((p) => p.id === promptId);

// Each in a file of its own, asked for when it is to be shown and never before Finish (PR-008).
const REFERENCES: Record<string, () => Promise<{ default: string }>> = {
  "rate-limiter.dsl": () => import("eventline-app/examples/rate-limiter.dsl?raw"),
  "payment-webhook.dsl": () => import("eventline-app/examples/payment-webhook.dsl?raw"),
  "billing.dsl": () => import("eventline-app/examples/billing.dsl?raw"),
  "twitter-pure.dsl": () => import("eventline-app/examples/twitter-pure.dsl?raw"),
};
export const loadReference = ({ reference }: Prompt) => REFERENCES[reference]().then((m) => m.default);

const minutes = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

/** The time that is left or over, in words. */
export function timeLeft(p: Practice, prompt: Prompt): string {
  const { seconds, overtime } = rules.remaining(p, prompt.minutes);
  if (overtime ? seconds < 60 : seconds === 0) return "Time is up";
  if (overtime) return `${minutes(Math.floor(seconds / 60))} over`;
  return seconds < 60 ? "Less than a minute left" : `${minutes(Math.ceil(seconds / 60))} left`;
}
export const timeUsed = (p: Practice, prompt?: Prompt) => {
  const used = Math.floor(p.elapsedSeconds / 60);
  return prompt ? `${used} of ${minutes(prompt.minutes)}` : minutes(used);
};
export const dayOf = (p: Practice) => new Date(p.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
export const met = (p: Practice, prompt: Prompt) => prompt.requirements.filter((r) => p.covered.includes(r.id)).length;
