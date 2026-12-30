import type { Rect } from "./layout.ts";

/** The part of the drawing on screen, in the drawing's own coordinates. Read from the page, since panning and pinching change it without a render. */
export function visiblePart(el: HTMLElement, svg: SVGSVGElement, box: Rect) {
  const c = el.getBoundingClientRect(), s = svg.getBoundingClientRect();
  const scale = s.width / box.w;
  return {
    x: box.x + (c.left - s.left) / scale,
    y: box.y + (c.top - s.top) / scale,
    w: el.clientWidth / scale,
    h: el.clientHeight / scale,
    scale,
  };
}

/** Calls back now and whenever that part changes. Returns how to stop. */
export function onVisiblePart(el: HTMLElement, svg: SVGSVGElement, sync: () => void) {
  sync();
  const ro = new ResizeObserver(sync);
  ro.observe(el);
  ro.observe(svg);
  el.addEventListener("scroll", sync, { passive: true });
  return () => {
    ro.disconnect();
    el.removeEventListener("scroll", sync);
  };
}
