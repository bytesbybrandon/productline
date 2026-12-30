import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { drawings } from "./landing/drawings.mjs";
import { modelOf, playLink } from "./landing/sentence.ts";

// productline's landing page at the top of the site, its docs (spec 094) and the privacy page of all four products: plain HTML with the engines' drawings written into it, and one small script.
const pages = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../pages.json"), "utf8"));
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const landing = path.resolve(import.meta.dirname, "landing");
/** What both pages have, which can hold places itself. */
const parts = Object.fromEntries(fs.readdirSync(`${landing}/parts`).map((file) => [path.parse(file).name, fs.readFileSync(`${landing}/parts/${file}`, "utf8").trim()]));
const billing = fs.readFileSync(path.resolve(import.meta.dirname, "src/examples/frontline/billing.dsl"), "utf8");

/** Fills each {{place}} of a page, and fails when one has nothing to go in it. */
function fill(): Plugin {
  let drawn: ReturnType<typeof drawings> | undefined;
  return {
    name: "landing-fill",
    transformIndexHtml: {
      order: "pre",
      handler: async (html, { filename }) => {
        const first = modelOf({ who: "customer", does: "open an invoice", fact: "invoice opened" });
        if (!("text" in first)) throw new Error(first.wrong);
        const places: Record<string, string> = {
          ...parts, ...(await (drawn ??= drawings())),
          // The page's drawing is made with the set Language, and the app starts with another one.
          billing: `${playLink(pages.productline, billing)}&amp;p=core`,
          site: pages.site, eventline: pages.root, archline: pages.archline, frontline: pages.frontline, app: pages.productline,
          sentence: escape(first.text), play: playLink(pages.productline, first.text),
        };
        const write = (text: string): string => text.replace(/\{\{([\w-]+)\}\}/g, (_, name) => {
          if (!places[name]) throw new Error(`${filename} asks for {{${name}}}, which nothing writes`);
          return name in parts ? write(places[name]) : places[name];
        });
        return write(html);
      },
    },
  };
}

export default defineConfig({
  root: landing,
  base: pages.site,
  css: { postcss: {} }, // no Tailwind here
  // The manifest is for scripts/check-route-weights.mjs, as in the app's own builds.
  build: { manifest: true, outDir: path.resolve(import.meta.dirname, "dist-landing"), emptyOutDir: true, rolldownOptions: { input: [`${landing}/index.html`, `${landing}/docs/index.html`, `${landing}/privacy/index.html`] } },
  plugins: [fill()],
});
