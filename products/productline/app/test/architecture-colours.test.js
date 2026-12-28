// The contrast inside Architecture's drawing in both modes (spec 078 D14, FR-065): axe leaves the text of an SVG undecided.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(`../src/styles/${name}`, import.meta.url), "utf8");
/** The colours of the block that starts with `selector`: hex, or hue, saturation and lightness. */
const values = (css, selector) => {
  const at = css.indexOf(`\n${selector} {`);
  assert.notEqual(at, -1, selector);
  return Object.fromEntries([...css.slice(at, css.indexOf("\n}", at)).matchAll(/--(?:al-)?([\w-]+): (#[0-9a-f]{6}\b|\d+ \d+% \d+%)/g)].map((m) => [m[1], m[2]]));
};
const rgb = (colour) => {
  if (colour[0] === "#") return [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
  const [h, s, l] = colour.split(" ").map(parseFloat);
  return [0, 8, 4].map((n) => l / 100 - (s / 100) * Math.min(l / 100, 1 - l / 100) * Math.max(-1, Math.min((n + h / 30) % 12 - 3, 9 - ((n + h / 30) % 12), 1)));
};
const light = (colour) => {
  const [r, g, b] = rgb(colour).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

const base = values(read("theme.css"), ":root");
const own = read("productline.css");
const MODES = {
  dark: { ...base, ...values(own, 'html:root[data-mode="dark"]') },
  light: { ...base, ...values(own, 'html:not([data-mode="dark"]) :is(#diagram-region, aside.right-0)') },
};

for (const [mode, c] of Object.entries(MODES)) {
  test(`${mode}: the drawing's text has 4.5:1, and its icons and arrows 3:1`, () => {
    const low = [];
    const check = (front, back, least) => contrast(c[front], c[back]) < least && low.push(`${front} on ${back}: ${contrast(c[front], c[back]).toFixed(2)}`);
    const kinds = Object.keys(c).filter((k) => k.startsWith("kind-"));
    assert.equal(kinds.length, 15);
    for (const part of ["node-bg", "trace-bg", "added-bg"]) {
      for (const text of ["ink", "ink-soft", "trace"]) check(text, part, 4.5);
      for (const kind of kinds) check(kind, part, 3);
    }
    check("ink-soft", "label-bg", 4.5);
    // The names of parts that a highlight fades are left out: they are faint on purpose, so that the highlighted ones stand out.
    for (const line of ["edge", "trace", "added", "selected"]) check(line, "paper", 3);
    assert.deepEqual(low, []);
  });

  test(`${mode}: the text of the Timeline's pressed entry has 4.5:1`, () => {
    const on = { ...c, ...values(own, 'html button[aria-pressed="true"]:is(.border, .bg-primary)') };
    const pairs = [["foreground", "background"], ["muted-foreground", "background"], ["added", "background"], ["destructive", "background"], ["muted-foreground", "muted"], ["added", "added-bg"], ["destructive", "error-bg"]];
    assert.deepEqual(pairs.map(([a, b]) => [a, b, contrast(on[a], on[b])]).filter(([, , ratio]) => !(ratio >= 4.5)), []);
  });

  test(`${mode}: the icon of a selected row in the Trace list has 3:1`, () => {
    const on = { ...c, ...values(own, 'html button[aria-pressed="true"]:is(.border, .bg-primary)') };
    assert.ok(own.includes('html button[aria-pressed="true"] [class*="al-kind-"] { color: inherit; }'), "the icon has the row's own text colour");
    assert.ok(contrast(on["primary-foreground"], on.background) >= 3);
  });
}
