// tsc reads @/route-table as the archline table (tsconfig.app.json), so this fails the typecheck
// when the tables stop exporting the same thing (spec 071 research R2). Nothing imports this file.
import type { RouteTable as Archline } from "./archline";
import type { RouteTable as Productline } from "./productline";
import type { RouteTable as Frontline } from "./frontline";
import type { RouteTable as Eventline } from "./eventline";
import type * as Words from "../lib/words";
import type * as EventlineWords from "../lib/eventline-words";

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const sameExport: Same<typeof Archline, typeof Productline> = true;
export const sameEventline: Same<typeof Archline, typeof Eventline> = true;
export const sameWords: Same<keyof typeof Words, keyof typeof EventlineWords> = true;
export const sameFrontline: Same<typeof Archline, typeof Frontline> = true;
