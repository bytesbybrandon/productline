import type { Page } from "@playwright/test";

/** A reader's own text spacing, at the values of WCAG 1.4.12 (#496). */
export const space = async (page: Page) => {
  await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }" });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

/**
 * The buttons, links, labels, tabs and headings whose words do not fit: they run out of their own box or off the window, or lie over the
 * words of another one. What scrolls sideways on its own, what is fixed or sticky, and drawings are left out.
 */
export const cramped = (page: Page) =>
  page.evaluate(() => {
    const name = (el: Element) => (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    /** Where the words are, line by line, without those that only a screen reader gets. */
    const lines = (el: Element) => {
      const found: DOMRect[] = [];
      const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode as Text;
        const { width, height } = text.parentElement!.getBoundingClientRect();
        if (!text.data.trim() || width <= 1 || height <= 1 || !text.parentElement!.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        found.push(...[...range.getClientRects()].filter((r) => r.width > 2));
      }
      return found;
    };
    const within = (el: Element, is: (s: CSSStyleDeclaration) => boolean) => {
      for (let at: Element | null = el; at; at = at.parentElement) if (is(getComputedStyle(at))) return true;
      return false;
    };
    const wide = document.documentElement.clientWidth;
    const out = document.documentElement.scrollWidth > wide ? [`the page is ${document.documentElement.scrollWidth} px wide in ${wide}`] : [];
    const all = [...document.querySelectorAll("button, a, label, [role=tab], h1, h2, h3")]
      .filter((el) => !el.closest("svg, [aria-hidden=true], [inert], .skip") && !within(el, (s) => /auto|scroll/.test(s.overflowX)))
      .map((el) => ({ el, at: lines(el), stays: within(el, (s) => /fixed|sticky/.test(s.position)) }));
    for (const { el, at } of all) {
      if (at.some((r) => r.left < -1 || r.right > wide + 1)) out.push(`${name(el)}: off the window`);
      const own = el.getBoundingClientRect();
      const { display, borderTopWidth, borderTopColor } = getComputedStyle(el);
      if (display === "inline" || borderTopWidth === "0px" || borderTopColor === "rgba(0, 0, 0, 0)") continue;
      if (at.some((r) => r.right > own.right - el.clientLeft + 1 || r.top < own.top + el.clientTop || r.bottom > own.bottom - el.clientTop)) out.push(`${name(el)}: out of its box`);
    }
    const flow = all.filter((x) => !x.stays);
    flow.forEach((a, i) => flow.slice(i + 1).forEach((b) => {
      if (a.el.contains(b.el) || b.el.contains(a.el)) return;
      const over = a.at.some((p) => b.at.some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4));
      if (over) out.push(`${name(a.el)}: over ${name(b.el)}`);
    }));
    return out;
  });
