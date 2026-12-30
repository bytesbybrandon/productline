import { expect, type Locator } from "@playwright/test";

/** What a person sees of a control, with the clear fills left out. */
const look = (l: Locator) => l.evaluate((el) => { const s = getComputedStyle(el); return { fill: s.backgroundColor, words: s.color }; });
/** The contrast theme's own colour, as the page gets it. */
const system = (l: Locator, name: string) => l.evaluate((el, n) => { const s = el.ownerDocument.body.appendChild(el.ownerDocument.createElement("i")); s.style.color = n; const c = getComputedStyle(s).color; s.remove(); return c; }, name);

/** In forced colours, what is chosen has the theme's fill and words for that, and the one beside it does not (#496). */
export async function expectChosen(chosen: Locator, other: Locator) {
  await expect(chosen).toBeVisible();
  const mark = { fill: await system(chosen, "Highlight"), words: await system(chosen, "HighlightText") };
  await expect.poll(() => look(chosen)).toEqual(mark);
  expect((await look(other)).fill).not.toBe(mark.fill);
}

/** In forced colours, a button that is only a fill has a line around it. */
export async function expectLine(button: Locator) {
  await expect(button).toHaveCSS("border-top-style", "solid");
  await expect(button).toHaveCSS("border-top-width", "1px");
}
