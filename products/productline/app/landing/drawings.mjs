// The landing page's drawings of the billing example, written by the engines while the site is built (spec 094 FR-002, FR-003):
// eventline's board, archline's DiagramCanvas drawn without a browser, and frontline's screen, with the colors the app has for them.
// It throws when an engine refuses the example or does not draw a name that the page marks.
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import eventline from "eventline-axi";
import { createServer, loadConfigFromFile } from "vite";
import { BLOCKS } from "./room.ts";

const APP = `${import.meta.dirname}/../`;
const read = (file) => fs.readFileSync(APP + file, "utf8");
const NAME = "openInvoice";

/** `text` with `from` replaced once; throws when it is not there, because then the drawing has changed. */
function put(text, from, to, what) {
  if (!(typeof from === "string" ? text.includes(from) : from.test(text))) throw new Error(`the landing page's drawings: ${what}`);
  return text.replace(from, () => to);
}
const once = (text, pattern, what) => {
  const found = pattern.exec(text);
  if (!found) throw new Error(`the landing page's drawings: ${what}`);
  return found;
};

/** One board for both modes: where the light and the dark one differ, a value that CSS sets. Its one arrowhead is named after its color, so it gets a name for both. */
function board(model) {
  const [light, dark] = ["light", "dark"].map((theme) => eventline.render(model, "eventmodel", "svg", theme).replace(/\bhead-[0-9a-f]{6}/g, "head").split(/(#[0-9a-f]{6})/));
  if (light.length !== dark.length) throw new Error("the landing page's drawings: eventline's light and dark boards differ in more than colors");
  const values = new Map();
  const svg = light.map((part, i) => {
    if (part === dark[i]) return part;
    if (!/^#/.test(part)) throw new Error("the landing page's drawings: eventline's light and dark boards differ in more than colors");
    const both = `${part} ${dark[i]}`;
    if (!values.has(both)) values.set(both, `--m${values.size}`);
    return `var(${values.get(both)})`;
  }).join("");
  const css = (mode) => [...values].map(([both, name]) => `${name}: ${both.split(" ")[mode]};`).join(" ");
  // An SVG attribute takes no var(), a style does.
  const styled = svg.replace(/<[a-z]+ [^>]*var\([^>]*>/g, (tag) => {
    const styles = [];
    const rest = tag.replace(/ (fill|stroke)="(var\([^"]*\))"/g, (_, key, value) => { styles.push(`${key}:${value}`); return ""; });
    return styles.length ? rest.replace(/ ?\/?>$/, (end) => ` style="${styles.join(";")}"${end}`) : tag;
  });
  return { svg: styled, light: css(0), dark: css(1) };
}

/** The same drawing in two places of one page: another window on it, and ids of its own. */
const place = (svg, id, box, label) => {
  const [, , width, height] = box;
  const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  return ids.reduce((s, was) => s.replaceAll(` id="${was}"`, ` id="${was}-${id}"`).replaceAll(`url(#${was})`, `url(#${was}-${id})`), svg)
    .replace(/<svg [^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}" viewBox="${box.join(" ")}" preserveAspectRatio="xMidYMin" width="${width}" height="${height}">`);
};
const mark = (svg, tag, as) => put(svg, tag, tag.replace(/^<(\w+)/, `<$1 data-line="${as}"`), `no box for the ${as}`);

/** Each name of a model once: its commands, events, read models and workers. */
export const namesOf = ({ commands, events, views, policies }) => [...new Set([...commands.map((c) => c.name), ...events.keys(), ...views.map((v) => v.name), ...policies.flatMap((p) => p.rules.map((r) => r.worker))])];

const HAS = "OverdueInvoices";
const code = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * What the docs say about a cache in the .arch text while the model changes. It throws when an engine sees that another way than the page tells it.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (site build, run once per build or dev start)
 * - Complexity: O(T) where T = length of the model's text
 * - Cyclomatic Complexity (CC): 4 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured; test/landing.test.ts reaches the good example
 * - CRAP Score: 4.0 at full coverage; threshold <= 25
 * - Caching: none
 */
function changes({ archReferences, parseArch }, open, text) {
  const line = once(text, new RegExp(`readmodel ${HAS}.*`), `the example has no ${HAS}`)[0];
  const renamed = line.replace(HAS, "LateInvoices");
  const [choice, byId] = [HAS, "#overdue-invoices"].map((name) => `cache ${name} redis ttl 5m`);
  const half = line.slice(0, line.indexOf("*"));
  /** The rules that archline finds broken by `arch` once the model has `now` in place of the line, or null when the model cannot be read. */
  const found = (now, arch) => {
    const doc = open(text.replace(line, () => now));
    return doc && parseArch(arch, archReferences(doc.draft)).diagnostics.map((d) => d.rule);
  };
  const id = "@id(overdue-invoices)";
  if (found(line, choice)?.length !== 0 || found(half, choice) !== null || found(renamed, choice)?.join() !== "unknown-reference" || found(`${renamed}\n    ${id}`, byId)?.length !== 0) throw new Error("the docs page's three states: an engine reads them in another way");
  const strong = (text, name) => code(text).replace(name, `<mark>${name}</mark>`);
  return {
    choice, line: code(line), "line-half": code(half), "line-renamed": strong(renamed, "LateInvoices"),
    "line-id": `${strong(renamed, "LateInvoices")}\n  <mark>${id}</mark>`, "choice-id": strong(byId, "#overdue-invoices"),
  };
}

/**
 * What fills the places of both pages, by name. `text` is an eventline model that has the names the page writes about.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (site build, run once per build or dev start)
 * - Complexity: O(S) where S = characters in the drawings, for each id in them
 * - Cyclomatic Complexity (CC): 9 measured with ESLint's complexity rule; target <= 15
 * - Branch Coverage: not measured; test/landing.test.ts reaches the good example, a refused model and a missing name
 * - CRAP Score: 9.0 at full coverage; threshold <= 25
 * - Caching: none; vite.landing.config.ts keeps the result for the dev server
 */
export async function drawings(text = read("src/examples/frontline/billing.dsl")) {
  // The app's aliases without its plugins: its React plugin writes development JSX for a server, which React's production build refuses.
  const { config: { define, resolve } } = await loadConfigFromFile({ command: "build", mode: "productline" }, `${APP}vite.config.ts`);
  const vite = await createServer({
    root: APP, configFile: false, define, resolve, oxc: { jsx: { runtime: "automatic", development: false } },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: `${APP}node_modules/.vite-landing-drawings`,
  });
  try {
    const load = (file) => vite.ssrLoadModule(`/src/${file}`);
    const [archline, { createEngine }, { DiagramCanvas }, { TooltipProvider }, frontline, design] = await Promise.all(["lib/archline.ts", "lib/engine.ts", "components/archline/DiagramCanvas.tsx", "components/ui/tooltip.tsx", "lib/frontline.ts", "lib/frontline-design.ts"].map(load));

    /* ---------- Model ---------- */
    const parsed = eventline.parse(text);
    const names = namesOf(parsed);
    const { svg, light, dark } = board(parsed);
    const [, wide, high] = once(svg, /viewBox="0 0 (\d+) (\d+)"/, "eventline's board has no size");
    // Without the name of the system and the text only for screen readers: each place has a name of its own.
    const plain = svg.replace(/<title[\s\S]*?<\/desc>/, "").replace(/<text[^>]*>BillingPlatform[^<]*<\/text>/, "")
      // The page cuts off the legend, which alone says what the star at an arrow means (#667).
      .replace(/<path class="star"[^>]*><path[^>]*>|<text[^>]*>\* = [^<]*<\/text>/g, "");
    const command = once(plain, new RegExp(`data-id="cmd:${NAME}"[\\s\\S]*?</g>`), `eventline draws no ${NAME}`)[0];
    const model = put(plain, command, mark(command, [...command.matchAll(/<rect[^>]*>/g)].at(-1)[0], "command"), `eventline draws no ${NAME}`);

    /* ---------- Architecture ---------- */
    const engine = createEngine();
    const draftOf = (model) => {
      const read = archline.importEventline(model, "billing");
      return read.ok ? engine.importDraft(engine.initialState(), read.value).value : null;
    };
    const draft = draftOf(text);
    const view = archline.project(draft);
    const service = view.nodes.find((node) => node.kind === "service" && node.sourceRefs.includes(NAME));
    if (!service) throw new Error(`the landing page's drawings: archline has no service for ${NAME}`);
    const canvas = createElement(DiagramCanvas, { view, positions: draft.positions ?? {}, selectedNodeId: service.id, tracedIds: new Set(), addedIds: new Set(), snap: false, traffic: null, fitSignal: 0, onSelectNode() {}, onMoveNode() {} });
    const drawn = once(renderToStaticMarkup(createElement(TooltipProvider, null, canvas)), /<svg[^>]*data-testid="diagram"[\s\S]*?<\/svg>(?=<\/div>)/, "archline draws no diagram")[0];
    // A part is no button here, so it has no name, no place in the Tab order and no motion (FR-009).
    const [open] = once(drawn, /<svg [^>]*>/, "archline draws no diagram");
    const still = open + drawn.slice(open.length).replace(/ (?:tabindex|role|aria-[a-z]+|data-testid)="[^"]*"/g, "").replace(/ al-enter\b/g, "").replace(/ style="animation-delay[^"]*"/g, "");
    const part = once(still, new RegExp(`data-node-id="${service.id}"[\\s\\S]*?</g>`), "archline draws no service")[0];
    const arch = put(still, part, mark(part, once(part, /<rect[^>]*al-node-box[^>]*>/, "archline's service has no box")[0], "service"), "archline draws no service");
    if (!arch.includes(`>${NAME}<`)) throw new Error(`the landing page's drawings: archline draws no ${NAME}`);

    /* ---------- Screens ---------- */
    const { ok, message, result } = frontline.runFrontline(text);
    if (!ok) throw new Error(`the landing page's drawings: frontline refuses the example: ${message}`);
    const page = result.screens.find((s) => s.parts.some((p) => p.name === NAME));
    if (!page) throw new Error(`the landing page's drawings: frontline has no screen for ${NAME}`);
    const { theme } = design.readTokens(read("src/examples/frontline/billing.tokens.json"));
    const screen = (state) => design.drawScreen(result, { screen: page, state, next: "#", theme, to: () => "#" });
    const form = put(screen("all"), 'class="g-form"', 'class="g-form" data-line="form"', "frontline draws no form");
    if (!form.includes(">Open invoice<")) throw new Error(`the landing page's drawings: frontline writes ${NAME} in another way`);
    const refused = screen("reject:AMOUNT_INVALID");
    if (!refused.includes("f-film")) throw new Error("the landing page's drawings: frontline finds nothing missing in the refusal");
    // Nothing in it can be used, so it is a picture (FR-009).
    const picture = (html, label) => `<div role="img" aria-label="${label}"><div inert>${html}</div></div>`;

    /* ---------- the colors ---------- */
    const theme1 = read("src/styles/theme.css");
    const own = read("src/styles/productline.css");
    const values = (css, selector) => {
      const block = css.slice(css.indexOf(`\n${selector} {`)).split("\n}")[0];
      const found = block.match(/--al-(?!pencil)[\w-]+: [^;]+;/g);
      if (!css.includes(`\n${selector} {`) || !found) throw new Error(`the landing page's drawings: no colors for Architecture in "${selector}"`);
      return found.join(" ");
    };
    const rules = [...theme1.matchAll(/^\.al-(?:grid|edge|arrow|node|kind)[^{]*\{[^}]*\}/gm)].map((m) => m[0]).join("\n")
      .replace(/\s*transition:[^;]+;/g, ""); // or the boxes would change color after the rest of the page
    const css = `:root { ${values(theme1, ":root")} ${values(own, 'html:not([data-mode="dark"]) :is(#diagram-region, aside.right-0)')} ${light} }
:root[data-mode="dark"] { ${values(own, 'html:root[data-mode="dark"]')} ${dark} }
${rules}
${design.CSS}`;

    return {
      css,
      shown: `${names.filter((name) => BLOCKS.some((b) => b.id === name)).length}`, names: `${names.length}`, // the homepage says how much of the example the Room has
      ...changes(archline, draftOf, text),
      "model-near": place(model, "near", [140, 56, 330, 340], "Part of the billing example's event model: a customer opens an invoice, and that is recorded")
        .replace(/<text x="38"[\s\S]*?<\/text>/g, "") // the names of the rows, which this window cuts
        .replace("</svg>", `<rect y="${high - 52}" width="${wide}" height="${high}" style="fill:var(--night)"/></svg>`), // over the legend, which it cuts too
      "model-whole": place(model, "whole", [28, 56, wide - 65, high - 105], "The billing example as an event model"),
      "arch-near": place(arch, "near", [30, 40, 520, 440], "Part of the billing example's architecture: the API Server takes that command from the customer"),
      "arch-whole": place(arch, "whole", [40, 40, 1160, 450], "The billing example as an architecture"),
      screen: picture(form, "The screen InvoicesPage of the billing example, with a form that opens an invoice"),
      refused: picture(refused, "The same screen after a refused amount: a red strip says that AMOUNT_INVALID has no message"),
    };
  } finally {
    await vite.close();
  }
}
