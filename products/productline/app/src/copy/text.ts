// The text that "Copy for your AI" copies (spec 100 FR-006 to FR-014). It is put together here and sent nowhere.
import type { Block, OneContext, Tie } from "./block.ts";
import { LAST, taskLines, type App, type Task } from "./tasks.ts";

type Severity = "error" | "warn" | "info";
/** What a check says, as each engine's findings have it. */
export interface Said {
  message: string;
  severity?: Severity;
  line?: number | null;
  subject?: { line: number } | null;
  accepted?: { reason: string };
}
export type Side = "model" | "architecture" | "screens";
export interface Parts {
  app: App;
  task: Task;
  /** As it is typed at this moment. */
  model: string;
  architecture?: string;
  tokens?: string;
  /** The findings of each side; null when its engine did not load. */
  findings: Partial<Record<Side, Said[] | null>>;
  context?: OneContext | null;
  guide: { model: string; architecture?: string; screens?: string; tokens?: string };
}
export const SIDES: Record<Side, string> = { model: "the model", architecture: "the architecture", screens: "the screens" };
const sidesOf = (findings: Parts["findings"]) => (Object.keys(SIDES) as Side[]).filter((s) => findings[s] !== undefined);
/** The sides whose checks could not be run. */
export const notRun = (findings: Parts["findings"]) => sidesOf(findings).filter((s) => findings[s] === null);

/** A fence longer than any row of backticks in the text, so that nothing in the text can close it (FR-008). */
export function fenced(text: string, language = ""): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${text.replace(/\n+$/, "")}\n${fence}`;
}

const WORD: Record<Severity, string> = { error: "error", warn: "warning", info: "hint" };
/** Where a line of the whole text is in what is copied: null for one that is left out. */
function placeIn(blocks: Block[] | undefined, line: number): string | null {
  if (!blocks) return `line ${line}`;
  const n = blocks.findIndex((b) => b.from <= line && line <= b.to);
  return n < 0 ? null : `${blocks.length > 1 ? `block ${n + 1}, ` : ""}line ${line - blocks[n].from + 1}`;
}
/** A finding in one line; null for one about a part that is not copied. */
function said({ message, severity, line, subject, accepted }: Said, context: OneContext | null | undefined): string | null {
  const at = line ?? subject?.line;
  const place = at ? placeIn(context?.blocks, at) : "";
  if (place === null || (!at && context && !message.includes(context.name))) return null;
  const head = [severity && WORD[severity], place].filter(Boolean).join(", ");
  return `- ${head && `${head}: `}${message}${accepted ? ` (kept on purpose: ${accepted.reason})` : ""}`.replace(/\s*\n\s*/g, " ");
}

/** What is said of one side. The architecture text is copied whole, so its lines are its own. */
const linesOf = (found: Said[], side: Side, context: Parts["context"]) => found.map((f) => said(f, side === "architecture" ? null : context)).filter((l) => l !== null);

function findingsPart({ findings, context }: Parts): string[] {
  return sidesOf(findings).map((side) => {
    const found = findings[side];
    if (!found) return `The checks of ${SIDES[side]} could not be run, so their findings are missing here.`;
    const lines = linesOf(found, side, context);
    return lines.length ? `About ${SIDES[side]}:\n\n${fenced(lines.join("\n"))}` : `About ${SIDES[side]}: nothing.`;
  });
}

const some = (n: number, word: string) => (n ? [`${n} ${word}${n === 1 ? "" : "s"}`] : []);
/** How much of what the checks found is in the copy, as "3 hints, 7 gaps"; what the screens leave out are gaps, as on their side. */
export function countsOf({ findings, context }: Pick<Parts, "findings" | "context">): string {
  const kept = (side: Side) => (findings[side] ?? []).filter((f) => linesOf([f], side, context).length);
  const both = [...kept("model"), ...kept("architecture")];
  return [...(["error", "warn", "info"] as const).flatMap((s) => some(both.filter((f) => f.severity === s).length, WORD[s])), ...some(kept("screens").length, "gap")].join(", ");
}

const tie = ({ name, context }: Tie) => `- ${name} (${context ? `context ${context}` : "outside any context"})`;
function modelPart({ model, context }: Parts): string[] {
  if (!context) return [fenced(model, "eventline")];
  const edge = [
    ...(context.uses.length ? ["Names from outside that it uses:", ...context.uses.map(tie)] : []),
    ...(context.used.length ? ["Names of its own that the rest of the model uses:", ...context.used.map((t) => `- ${t.name}`)] : []),
  ];
  return [
    `This is one context, ${context.name}, of a larger model.`,
    ...context.blocks.map((b) => fenced(b.text, "eventline")),
    ...(edge.length ? ["What is used across its edge, which must keep its name:", fenced(edge.join("\n"))] : []),
  ];
}

/**
 * The whole text to copy: the task, the texts, the findings, the guide, and last the heading under which the person writes.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (one press, and once per choice)
 * - Complexity: O(T + F) where T = the texts, F = findings
 * - Cyclomatic Complexity (CC): 11 measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: test/copy-text.test.ts; target >= 70%
 * - CRAP Score: 11.0 at full coverage; threshold <= 25
 * - Caching: none
 */
export function copyText(p: Parts): string {
  const { architecture, tokens, context, guide } = p;
  const others = [...(architecture ? ["architecture text"] : []), ...(tokens ? ["tokens file"] : [])];
  const hasModel = p.model.trim() !== "";
  const task = taskLines(p.task, p.app, hasModel, context ? { name: context.name, blocks: context.blocks.length } : null, others);
  const parts: [string, string[]][] = [
    ["What I ask", [`I have a model written in eventline, a small text language. A short guide to it is below.\n${task.join("\n")}`]],
    ...(hasModel ? [["The model", modelPart(p)] as [string, string[]]] : []),
    ...(architecture ? [["The architecture text", [fenced(architecture, "arch")]] as [string, string[]]] : []),
    ...(tokens ? [["The tokens file", [fenced(tokens, "json")]] as [string, string[]]] : []),
    ...(hasModel ? [["What the checks found", ["A line is counted from the first line of the text that it is about.", ...findingsPart(p)]] as [string, string[]]] : []),
  ];
  const last = LAST[p.task];
  // The list that the task names stands at the end of the model's guide, so that guide comes last.
  const guides = [architecture && guide.architecture, guide.screens, tokens && guide.tokens, guide.model].filter((g) => !!g) as string[];
  return `${[...parts.map(([title, body]) => `# ${title}\n\n${body.join("\n\n")}`), ...guides.map((g) => g.trim()), ...(last ? [`# ${last}`] : [])].join("\n\n")}\n`;
}
