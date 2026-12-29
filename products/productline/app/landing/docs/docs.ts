// The docs page's script (spec 094). Everything else on the page works without one.
import type { View } from "../room";
import { all, roomInPlace } from "../shared";
import "./docs.css";

const parts = all<HTMLElement>("[data-view]");

/** Turns the Room to the side that the part in view is about. A side that somebody chose stays until they read on. */
roomInPlace((turn) => {
  let at: HTMLElement | undefined;
  const follow = () => {
    // Nobody has read on yet at the top, and the last part is too short to come up to the middle of the window.
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const now = scrollY < 40 ? undefined : end ? parts.at(-1) : parts.filter((part) => part.getBoundingClientRect().top <= innerHeight / 2).at(-1);
    if (now === at) return;
    at = now;
    turn((now?.dataset.view ?? "Corner") as View);
  };
  addEventListener("scroll", follow, { passive: true });
  follow();
});
