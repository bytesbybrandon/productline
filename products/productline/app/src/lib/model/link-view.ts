// What a link says after the project: eventline's &d=, &n=, &links=1 and &p=, and productline's &c= and &side= (spec 084 FR-005).
import { DIAGRAMS, type Diagram } from "./board-view.ts";
import { EVERYTHING, OVERVIEW, type Shown } from "./contexts-view.ts";
import { PROFILES, START, type Profile } from "./findings.ts";

export interface LinkView {
  diagram: Diagram;
  /** The id of the selected box. */
  selected: string | null;
  links: boolean;
  profile: Profile;
  /** The context, the overview or everything. */
  part: Shown;
}

// No name starts with a star, so a context called Overview or Everything is not taken for one of the two views.
const VIEWS = new Map<string, Shown>([["*overview", OVERVIEW], ["*everything", EVERYTHING]]);
const wordOf = (part: Shown) => [...VIEWS].find(([, view]) => view === part)?.[0] ?? encodeURIComponent(part!);
/** Undefined for a word that is neither a view nor a possible name. */
const partOf = (word: string | null): Shown | undefined => (VIEWS.has(word!) ? VIEWS.get(word!) : word && !word.startsWith("*") ? word : undefined);

export const headOf = (hash: string) => hash.split("&")[0];

/** `start` is the set of checks that opens without `&p=`. */
export function writeLinkView({ diagram, selected, links, profile, part }: Partial<LinkView>, side: string | null, start: Profile = START): string {
  let view = "";
  if (diagram && diagram !== "eventmodel") view += `&d=${diagram}`;
  if (selected) view += `&n=${encodeURIComponent(selected)}`;
  if (links) view += "&links=1";
  if (part !== undefined) view += `&c=${wordOf(part)}`;
  if (profile && profile !== start) view += `&p=${profile}`;
  return side ? `${view}&side=${encodeURIComponent(side)}` : view;
}

/** Only what the link says and this page knows; the rest opens as in any project. */
export function readLinkView(hash: string): { view: Partial<LinkView>; side: string | null } {
  const said = new URLSearchParams(hash.slice(headOf(hash).length));
  const diagram = DIAGRAMS.find((d) => d.kind === said.get("d"))?.kind;
  const profile = PROFILES.find((p) => p.id === said.get("p"))?.id;
  const part = partOf(said.get("c"));
  const selected = said.get("n");
  return {
    view: { ...(diagram && { diagram }), ...(profile && { profile }), ...(part !== undefined && { part }), ...(selected && { selected }), ...(said.get("links") === "1" && { links: true }) },
    side: said.get("side"),
  };
}

/** The link with another side, and another set of checks or part of the model where it is given. */
export function withSide(hash: string, side: string | null, changed: Partial<LinkView> = {}): string {
  const { view } = readLinkView(hash);
  return headOf(hash) + writeLinkView({ ...view, ...changed }, side);
}
