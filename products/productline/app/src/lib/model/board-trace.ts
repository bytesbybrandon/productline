// What leads to a box and what it leads to (spec 078 FR-021), as eventline's playground traces it.
import type { Box } from "./board-lines.ts";
import type { Diagram } from "./board-view.ts";

export interface Arrow {
  from: string;
  to: string;
}

function walk<A extends Arrow>(start: string, arrows: A[], from: "from" | "to", to: "from" | "to") {
  const next = new Map<string, A[]>();
  for (const a of arrows) next.set(a[from], [...(next.get(a[from]) ?? []), a]);
  const seen = new Set([start]);
  const used = new Set<A>();
  // A Set's loop also reaches what is added while it runs.
  for (const id of seen) {
    for (const a of next.get(id) ?? []) {
      used.add(a);
      seen.add(a[to]);
    }
  }
  return { seen, used };
}

/** Every box and arrow before and after `id`. */
export function lineage<A extends Arrow>(id: string, arrows: A[]): { boxes: Set<string>; arrows: Set<A> } {
  const up = walk(id, arrows, "to", "from");
  const down = walk(id, arrows, "from", "to");
  return { boxes: new Set([...up.seen, ...down.seen]), arrows: new Set([...up.used, ...down.used]) };
}

// What an arrow of the event model or the timeline says at its start and at its end, by the kinds of its two boxes: eventline's playground has the same words (#500, #628).
type Words = [start: string, end: string];
const SENDS: Words = ["Sends", "Sent by"];
const RECORDS: Words = ["Records", "Recorded by"];
const READS: Words = ["Read by", "Reads"];
const STARTS: Words = ["Starts", "Starts on"];
const SHOWS: Words = ["Shown on", "Shows"];
export const ARROW_WORDS: Record<string, Words> = {
  "actor>command": SENDS, "external>command": SENDS, "policy>command": SENDS,
  "command>event": RECORDS, "policy>event": RECORDS,
  "event>view": ["Feeds", "Fed by"], "view>command": READS, "view>policy": READS,
  "event>command": ["Checked by", "Checks"], "event>policy": STARTS, "timer>policy": STARTS,
  "view>screen": SHOWS, "view>actor": SHOWS, // only the timeline draws a read model's screen; eventline 2.3.0 calls it an actor (#635)
};
const WORDED = new Set<Diagram>(["eventmodel", "timeline"]);
const LINKS: Words = ["Links to", "Linked from"]; // the arrows of the other diagrams mean several things

/**
 * What the trace line says after the box's name: what it is, and what each arrow into and out of it means. The arrows of the event model and the timeline have words of their own.
 *
 * # Performance & Risk Budget
 * - Tier: P1
 * - Complexity: O(E) where E = arrows
 * - Cyclomatic Complexity (CC): 9 measured with ESLint's complexity rule; target <= 12
 * - Branch Coverage: every branch in test/board-trace.test.ts; target >= 80%
 * - CRAP Score: 9.0 at full coverage; threshold <= 15
 * - Caching: none
 */
export function traceWords(box: Box, repeat: boolean, arrows: Arrow[], boxes: Map<string, Box>, diagram: Diagram): string {
  const said = new Map<string, Set<string>>();
  const say = ({ from, to }: Arrow, end: 0 | 1, other: string) => {
    const word = ((WORDED.has(diagram) && ARROW_WORDS[`${boxes.get(from)?.kind}>${boxes.get(to)?.kind}`]) || LINKS)[end];
    said.set(word, (said.get(word) ?? new Set()).add(boxes.get(other)?.label ?? other));
  };
  for (const a of arrows) if (a.to === box.id) say(a, 1, a.from);
  for (const a of arrows) if (a.from === box.id) say(a, 0, a.to);
  const kind = box.kind === "view" ? "read model" : box.kind;
  const links = [...said].map(([word, names]) => ` ${word} ${[...names].join(", ")}.`).join("");
  return ` is ${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}${repeat ? " (repeat)" : ""}.${links || " Nothing links to it in this model."}`;
}
