// What a link says after the project: eventline's &d=, &n=, &links=1 and &p=, and productline's &side= (spec 084 FR-005).
import { DIAGRAMS, type Diagram } from "./board-view.ts";
import { PROFILES, type Profile } from "./findings.ts";

export interface LinkView {
  diagram: Diagram;
  /** The id of the selected box. */
  selected: string | null;
  links: boolean;
  profile: Profile;
}

export const headOf = (hash: string) => hash.split("&")[0];

export function writeLinkView({ diagram, selected, links, profile }: Partial<LinkView>, side: string | null): string {
  let view = "";
  if (diagram && diagram !== "eventmodel") view += `&d=${diagram}`;
  if (selected) view += `&n=${encodeURIComponent(selected)}`;
  if (links) view += "&links=1";
  if (profile && profile !== "core") view += `&p=${profile}`;
  return side ? `${view}&side=${encodeURIComponent(side)}` : view;
}

/** Only what the link says and this page knows; the rest opens as in any project. */
export function readLinkView(hash: string): { view: Partial<LinkView>; side: string | null } {
  const said = new URLSearchParams(hash.slice(headOf(hash).length));
  const diagram = DIAGRAMS.find((d) => d.kind === said.get("d"))?.kind;
  const profile = PROFILES.find((p) => p.id === said.get("p"))?.id;
  const selected = said.get("n");
  return {
    view: { ...(diagram && { diagram }), ...(profile && { profile }), ...(selected && { selected }), ...(said.get("links") === "1" && { links: true }) },
    side: said.get("side"),
  };
}

/** The link with another side, and another set of checks where one is given. */
export function withSide(hash: string, side: string | null, profile?: Profile): string {
  const { view } = readLinkView(hash);
  return headOf(hash) + writeLinkView({ ...view, profile: profile ?? view.profile }, side);
}
