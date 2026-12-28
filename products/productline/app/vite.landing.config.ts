import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { drawings } from "./landing/drawings.mjs";
import { modelOf, playLink } from "./landing/sentence.ts";

// productline's landing page at the top of the site (spec 094): plain HTML with the engines' drawings written into it, and one small script.
const pages = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../pages.json"), "utf8"));
const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Fills each {{place}} of the page, and fails when one has nothing to go in it. */
function fill(): Plugin {
  let drawn: ReturnType<typeof drawings> | undefined;
  return {
    name: "landing-fill",
    transformIndexHtml: {
      order: "pre",
      handler: async (html) => {
        const first = modelOf({ who: "customer", does: "open an invoice", fact: "invoice opened" });
        if (!("text" in first)) throw new Error(first.wrong);
        const places: Record<string, string> = {
          ...(await (drawn ??= drawings())),
          site: pages.site, eventline: pages.root, archline: pages.archline, frontline: pages.frontline, app: pages.productline,
          sentence: escape(first.text), play: playLink(pages.productline, first.text),
        };
        return html.replace(/\{\{([\w-]+)\}\}/g, (_, name) => {
          if (!places[name]) throw new Error(`landing/index.html asks for {{${name}}}, which nothing writes`);
          return places[name];
        });
      },
    },
  };
}

export default defineConfig({
  root: path.resolve(import.meta.dirname, "landing"),
  base: pages.site,
  publicDir: false,
  css: { postcss: {} }, // no Tailwind here
  // The manifest is for scripts/check-route-weights.mjs, as in the app's own builds.
  build: { manifest: true, outDir: path.resolve(import.meta.dirname, "dist-landing"), emptyOutDir: true },
  plugins: [fill()],
});
