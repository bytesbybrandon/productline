// The docs page's script (spec 094). Everything else on the page works without one.
import type { About, View } from "../room";
import { all, get, roomInPlace } from "../shared";
import "./docs.css";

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
    // Under the strip that a phone has, and less far down than the shortest part, so a link to a part never shows the next one.
    const line = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + 240;
    // Nobody has read on yet at the top, and the last part cannot always come up to the line.
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const now = scrollY < 40 ? undefined : end ? parts.at(-1) : parts.filter((part) => part.getBoundingClientRect().top <= line).at(-1);
    if (now === at) return;
    at = now;
    about(aboutOf(now));
    turn((now?.dataset.view ?? "Corner") as View);
  };
  addEventListener("scroll", follow, { passive: true });
  get(".pick").addEventListener("change", () => about(aboutOf(at)));
  follow();
});
