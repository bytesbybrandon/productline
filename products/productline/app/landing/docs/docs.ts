// The docs page's script (spec 094). Everything else on the page works without one.
import type { About, View } from "../room";
import { all, get, roomInPlace } from "../shared";
import "./docs.css";

/** How far each part is read before the next one has the Room, in pixels. */
const SHARE = 260;
const parts = all<HTMLElement>("[data-view]");
const SAYS = "The billing example as a room of blocks.";
const cached: About = { id: "OverdueInvoices", runs: "table, redis 5m", says: `${SAYS} On the Architecture wall, OverdueInvoices is a table with a cache.` };
const renamed: About = { id: "OverdueInvoices", name: "LateInvoices", says: `${SAYS} On the Architecture wall, LateInvoices is a table without a cache.` };

/** What a part says about the room, besides the side that it faces. */
function aboutOf(part?: HTMLElement): About {
  if (part?.id === "add") return { blank: true, says: `${SAYS} The Architecture wall is blank, and nothing else has changed.` };
  // With a half-typed line each side keeps its last drawing, so the cache is still there.
  if (part?.id === "follow") return get("[value=renamed]").matches(":checked") ? renamed : cached;
  return {};
}

/** Turns the Room to the side that the part in view is about. A side that somebody chose stays until they read on. */
roomInPlace(({ turn, about }) => {
  let at: HTMLElement | undefined;
  const follow = () => {
    const end = document.documentElement.scrollHeight - innerHeight;
    // Where a link to a part stops: under the strip that a phone has.
    const strip = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const stop = (part: HTMLElement) => Math.min(part.getBoundingClientRect().top + scrollY - strip, end);
    // A part starts when its top is 240 pixels under that. The last ones cannot all come up so far, so they start early enough for a share each.
    let next = end;
    const begun = [...parts].reverse().find((part) => scrollY >= (next = Math.min(stop(part) - 240, next - SHARE)));
    // A link shows its own part, also where the next one has started. Nobody has read on yet at the top.
    const linked = parts.find((part) => location.hash === `#${part.id}` && Math.abs(stop(part) - scrollY) < 2);
    const now = scrollY < 40 ? undefined : linked ?? begun;
    if (now === at) return;
    at = now;
    about(aboutOf(now));
    turn((now?.dataset.view ?? "Corner") as View);
  };
  addEventListener("scroll", follow, { passive: true });
  addEventListener("hashchange", follow); // two links can stop in the same place
  get(".pick").addEventListener("change", () => about(aboutOf(at)));
  follow();
});
