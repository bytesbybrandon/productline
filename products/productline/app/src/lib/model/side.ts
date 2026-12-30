// The open project, the diagram, links and part of its model that are shown, its chosen checks, its shown side and the place on it in the address (spec 078 FR-035, spec 086 FR-004, spec 098): #project=<id>&d=<diagram>&links=1&c=<context>&p=<checks>&side=<side>.
import type { Profile } from "./findings.ts";
import { writeLinkView, type LinkView } from "./link-view.ts";

export type Side = "model" | "architecture" | "screens";

export interface Address {
  id: string | null;
  /** As written: a side this page does not know stays readable, for the day it does. */
  side: string | null;
}

// Where the Screens side is, as frontline's own address names it.
const PLACE = ["screen", "state", "level", "size"];

/** The part of an address that says where the Screens side is, as a query. */
export function placeIn(hash: string): string {
  const said = new URLSearchParams(hash.split("&").slice(1).join("&"));
  return new URLSearchParams([...said].filter(([name]) => PLACE.includes(name))).toString();
}

/** What follows a side in an address; only Screens has a place. */
export const placeAfter = (side: string | null, place: string) => (side === "screens" && place ? `&${place}` : "");

export const writeAddress = (id: string, side: string | null, place = "", look: Partial<LinkView> = {}, start?: Profile) => `#project=${encodeURIComponent(id)}${writeLinkView(look, side, start)}${placeAfter(side, place)}`;

/** The address without a project, or with a damaged one, names nothing. */
export function readAddress(hash: string): Address {
  const m = /^#project=([^&]+)(.*)$/.exec(hash);
  try {
    if (m) return { id: decodeURIComponent(m[1]), side: new URLSearchParams(m[2]).get("side") };
  } catch {
    // A half-copied escape such as %E0%A4%A.
  }
  return { id: null, side: null };
}

/** The side to show: Model unless another one is asked for and on. */
export const sideOf = (asked: string | null, on: readonly Side[]): Side => on.find((side) => side === asked) ?? "model";
