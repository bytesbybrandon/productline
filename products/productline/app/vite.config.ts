import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { SPLIT } from "./src/lib/model/split.ts";
import { ROUTES, PRODUCTLINE_ROUTES, FRONTLINE_ROUTES, EVENTLINE_ROUTES } from "./src/routes.ts";

// The addresses below the Pages site, written only in pages.json (spec 010 FR-009, spec 071).
const pages = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../../pages.json"), "utf8"));

const src = (p: string) => path.resolve(import.meta.dirname, "src", p);
// productline's store, as Vite resolves it through the workspace link: its real path, never the package name.
const store = fs.realpathSync(path.resolve(import.meta.dirname, "../src"));
// archline's engine and frontline's, the same way (spec 075 FR-007).
const archlineEngine = fs.realpathSync(path.resolve(import.meta.dirname, "../../archline"));
const frontlineEngine = fs.realpathSync(path.resolve(import.meta.dirname, "../../frontline"));
// frontline's parts that the Screens side of productline shows too, and its engine (spec 086 FR-006).
const FRONTLINE_SHARED = [
  ...["Board", "Coverage", "Design", "Fix", "ModelLines", "Numbered", "Pick", "Play", "Screen", "Stage", "Tokens", "TokensEditor"].map((name) => src(`components/frontline/${name}.tsx`)),
  ...["fixes", "full", "light", "look", "menu", "name-buttons", "play", "run", "size", "tokens-editor"].map((name) => src(`hooks/use-${name}.ts`)),
  ...["", "-design", "-fix", "-gaps", "-lines", "-play", "-tokens", "-view"].map((name) => src(`lib/frontline${name}.ts`)),
  src("styles/frontline-parts.css"),
  frontlineEngine,
];
// What only frontline's build may hold (spec 075 FR-007).
const FRONTLINE_ONLY = [
  src("route-tables/frontline.tsx"),
  src("frontline-main.tsx"),
  src("pages/Frontline.tsx"),
  src("pages/FrontlineNotFound.tsx"),
  src("components/frontline"),
  src("styles/frontline.css"),
  src("pages/FrontlineLanding.tsx"),
  src("hooks/use-answers.ts"),
  src("hooks/use-dressed.ts"),
  src("icons/frontline.svg"),
  src("hooks/use-kept-model.ts"),
  src("hooks/use-message.ts"),
  src("hooks/use-peeling.ts"),
  src("lib/frontline-film.ts"),
  src("lib/frontline-font.ts"),
  src("hooks/use-model-pane.ts"),
  src("hooks/use-back.ts"),
  src("lib/frontline-models.ts"),
  src("lib/frontline-store.ts"),
  src("hooks/use-models.ts"),
  src("styles/frontline-landing.css"),
  src("pages/FrontlineDocs.tsx"),
  src("lib/frontline-docs.ts"),
  src("styles/frontline-docs.css"),
];

// What only the build of eventline's app may hold (spec 099).
const EVENTLINE_ONLY = [
  src("route-tables/eventline.tsx"),
  src("pages/Eventline.tsx"),
  src("lib/eventline-words.ts"),
  src("components/eventline"),
  src("hooks/use-attempt.ts"),
  src("lib/practice.ts"),
  src("styles/eventline.css"),
  src("icons/eventline.svg"),
];

// The one file of frontline that productline's page may load first, and eventline's app at all: data that imports nothing (spec 079 FR-025).
const FRONT_ANNOTATIONS = path.join(frontlineEngine, "src/annotations.js");

// eventline's kept app logic and the block comment scanner it uses, unchanged, through one adapter (spec 074 FR-001, research R1).
const eventline = (p: string) => fs.realpathSync(path.resolve(import.meta.dirname, "../../eventline", p));
const KEPT = {
  "eventline-app/complete": eventline("site/app/complete.js"),
  "eventline-app/explanations": eventline("lib/explanations.js"),
  "eventline-app/editing": eventline("site/app/editing.js"),
  "eventline-app/comments": eventline("lib/comments.js"),
  "eventline-app/store": eventline("site/app/store.js"),
  "eventline-app/session": eventline("site/app/session.js"),
  "eventline-app/zip": eventline("site/app/zip.js"),
  "eventline-app/practice": eventline("site/app/practice.js"),
};
// Practice's prompts and the models they are compared with, used where they are (spec 099, practice PR-013).
const KEPT_DATA = { "eventline-app/prompts": eventline("site/app/prompts.json"), "eventline-app/examples": eventline("examples") };

// What each build must not contain (spec 071 FR-004, research R3): a module id equal to, or below, one of these paths.
export const FORBIDDEN: Record<string, string[]> = {
  productline: [
    src("components/archline/Logo.tsx"),
    src("route-tables/archline.tsx"),
    src("pages/Landing.tsx"),
    src("pages/Docs.tsx"),
    src("components/site"),
    src("components/docs"),
    src("lib/persistence.ts"),
    src("lib/document-tab.ts"),
    src("components/archline/TwoTabs.tsx"),
    src("lib/rejected-document.ts"),
    src("lib/share-link.ts"),
    src("hooks/use-archline-document.ts"),
    src("hooks/use-share-links.ts"),
    ...FRONTLINE_ONLY,
    ...EVENTLINE_ONLY,
  ],
  // eventline's app has the Model side of productline and nothing of the other two (spec 099 SC-004).
  eventline: [
    src("route-tables/archline.tsx"),
    src("route-tables/productline.tsx"),
    src("pages/Landing.tsx"),
    src("pages/Docs.tsx"),
    src("pages/Index.tsx"),
    src("pages/Project.tsx"),
    src("lib/words.ts"),
    src("components/site"),
    src("components/docs"),
    src("components/archline/Workspace.tsx"),
    src("components/archline/Logo.tsx"),
    ...["ArchitecturePage", "ArchitectureSide", "Logo", "OnScreens", "ProductlineBar", "ScreensPage", "ScreensSide", "SideSwitch", "SidesPanel", "SidesSay", "TextFiles"].map((name) => src(`components/productline/${name}.tsx`)),
    ...FRONTLINE_SHARED,
    ...FRONTLINE_ONLY,
  ],
  archline: [
    src("route-tables/productline.tsx"),
    src("pages/Project.tsx"),
    src("lib/words.ts"),
    src("hooks/use-project.ts"),
    src("hooks/use-model-view.ts"),
    src("hooks/use-mode.ts"),
    src("lib/project.ts"),
    src("lib/project-store.ts"),
    src("lib/eventline-app.ts"),
    src("lib/model"),
    src("components/model"),
    src("components/productline"),
    eventline("site/app"),
    store,
    ...FRONTLINE_SHARED,
    ...FRONTLINE_ONLY,
    ...EVENTLINE_ONLY,
  ],
  frontline: [
    src("route-tables/archline.tsx"),
    src("route-tables/productline.tsx"),
    src("pages/Landing.tsx"),
    src("pages/Docs.tsx"),
    src("pages/Index.tsx"),
    src("pages/Project.tsx"),
    src("main.tsx"),
    src("lib/words.ts"),
    src("lib/engine.ts"),
    src("lib/archline.ts"),
    src("lib/project.ts"),
    src("lib/project-store.ts"),
    // productline's own parts, the drawing of spec 078 among them. spec 074's editor and eventline's kept app logic are shared with frontline (spec 081 FR-012).
    src("hooks/use-project.ts"),
    src("hooks/use-model-view.ts"),
    src("hooks/use-mode.ts"),
    src("components/model/ModelPage.tsx"),
    src("components/model/ModelBoard.tsx"),
    src("components/model/BoardCanvas.tsx"),
    src("components/productline"),
    archlineEngine,
    store,
    ...EVENTLINE_ONLY,
  ],
};

const inside = (id: string, p: string) => id === p || id.startsWith(p + path.sep);
const isShared = (id: string) => FRONTLINE_SHARED.some((p) => inside(id, p));

interface Chunk { type: string; isEntry?: boolean; imports?: string[]; moduleIds?: string[] }
/** The modules that a page loads before anything asks for more: those of its entry and of what that imports. */
function loadedFirst(bundle: Record<string, Chunk>): string[] {
  const seen = new Set<string>();
  const add = (name: string) => {
    if (seen.has(name) || !bundle[name]) return;
    seen.add(name);
    bundle[name].imports!.forEach(add);
  };
  Object.keys(bundle).filter((name) => bundle[name].isEntry).forEach(add);
  return [...seen].flatMap((name) => bundle[name].moduleIds!).map((id) => id.split("?")[0]);
}

/**
 * Fails the build when its module graph holds a module the other build owns (spec 071 FR-004), or productline's page loads the Screens side first (spec 086).
 * With PRINT_MODULE_GRAPH=1 it also prints every module id in the graph, for the pull request.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (build check, run once per build)
 * - Complexity: O(M * F) where M, F = modules in the graph and forbidden paths
 * - Cyclomatic Complexity (CC): 3 counted by hand; target <= 15
 * - Branch Coverage: not in the node --test lcov; every app build runs it, and the lane's leak experiment made it fail; target >= 70%
 * - CRAP Score: 3.0 computed; threshold <= 25
 * - Caching: none
 */
function moduleGraphCheck(mode: string): Plugin {
  return {
    name: "productline-module-graph-check",
    apply: "build",
    generateBundle(_options, bundle) {
      const ids = [...this.getModuleIds()].map((id) => id.split("?")[0]);
      if (process.env.PRINT_MODULE_GRAPH) process.stderr.write(`module graph of the ${mode} build:\n${ids.sort().join("\n")}\n`);
      const leaks = ids.filter((id) => FORBIDDEN[mode].some((p) => inside(id, p)) && !(mode === "productline" && isShared(id)) && !(mode === "eventline" && id === FRONT_ANNOTATIONS));
      const data = this.getModuleInfo(FRONT_ANNOTATIONS);
      if (data && data.importedIds.length + data.dynamicallyImportedIds.length) this.error(`${FRONT_ANNOTATIONS} must import nothing (spec 079 FR-025)`);
      const early = mode === "productline" ? loadedFirst(bundle as Record<string, Chunk>).filter((id) => isShared(id) && id !== FRONT_ANNOTATIONS) : [];
      if (early.length) this.error(`productline's page loads the Screens side before it opens (spec 086 FR-016):\n${early.join("\n")}`);
      if (leaks.length) this.error(`the ${mode} build holds modules it must not (spec 071 FR-004):\n${leaks.join("\n")}`);
    },
  };
}

// The saved mode goes on the page before anything is drawn (spec 078 FR-066): light unless dark was chosen. The key is prefKey("mode").
const MODE_FIRST = `<meta name="color-scheme" content="light" />
    <script>
      try {
        if (localStorage.getItem("productline.v1.ui.mode") === "dark") {
          document.documentElement.dataset.mode = "dark";
          document.querySelector("meta[name=color-scheme]").content = "dark";
        }
      } catch { /* Storage is blocked: the page opens light. */ }
    </script>`;

// eventline's app opens dark, as its landing page is (spec 099, question 4).
const EVENTLINE_MODE_FIRST = `<meta name="color-scheme" content="dark" />
    <script>
      document.documentElement.dataset.mode = "dark";
      try {
        if (localStorage.getItem("eventline.app.mode") === "light") {
          document.documentElement.dataset.mode = "light";
          document.querySelector("meta[name=color-scheme]").content = "light";
        }
      } catch { /* Storage is blocked: the page opens dark. */ }
    </script>`;
const EVENTLINE_SAYS = "Model a system in eventline: the text, its drawing and what to check in it. Models stay in this browser.";
const EVENTLINE_LINK = `<link rel="canonical" href="https://bytesbybrandon.github.io/productline/eventline/app/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="eventline" />
    <meta property="og:title" content="eventline" />
    <meta property="og:description" content="${EVENTLINE_SAYS}" />
    <meta property="og:url" content="https://bytesbybrandon.github.io/productline/eventline/app/" />
    <meta property="og:image" content="https://bytesbybrandon.github.io/productline/eventline/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="eventline, with a line of events streaming left to right" />
    <meta name="twitter:card" content="summary_large_image" />`;

// What a shared link to the app shows; the picture is the landing page's (landing/public/og.png).
const SHARED_LINK = `<link rel="canonical" href="https://bytesbybrandon.github.io/productline/app/" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="productline" />
    <meta property="og:title" content="productline" />
    <meta property="og:description" content="productline is one app for an event model, its architecture and its screens." />
    <meta property="og:url" content="https://bytesbybrandon.github.io/productline/app/" />
    <meta property="og:image" content="https://bytesbybrandon.github.io/productline/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="productline, beside a room with Model and Architecture on its walls and Screens on its floor" />
    <meta name="twitter:card" content="summary_large_image" />`;

/**
 * The Model page without what is in it, on the page until the script has loaded and React puts the page itself there (#571): the elements and
 * classes of TextPage and ModelPage, with the saved width of the text. Another side has another frame, so it opens as an empty page.
 * It goes in as a whole: the browser may draw what stands before a script, and would then draw the first width before the saved one.
 */
const modelFrame = (prefix: string) => `<div id="root"></div>
    <script>
      if (!/[&#]side=/.test(location.hash)) {
        let hidden = false, width = ${SPLIT.start};
        try {
          const split = localStorage.getItem("${prefix}.split");
          if (split !== null && Number.isFinite(Number(split))) width = Math.round(Math.min(${SPLIT.max}, Math.max(${SPLIT.min}, split)));
          hidden = localStorage.getItem("${prefix}.textHidden") === "on";
        } catch { /* Storage is blocked: the text has its first width. */ }
        document.getElementById("root").innerHTML = '<div class="model-alone min-h-[100dvh] bg-background"><header class="flex h-14 items-center border-b bg-card/90"></header><main><div class="model-page"' + (hidden ? ' data-text="hidden"' : "") + ' style="--mp-text: ' + width + '%">' + (hidden ? '<div class="mp-text" hidden></div>' : '<div class="mp-text"></div><div class="mp-edge"></div>') + '<div class="mp-drawing"></div></div></main></div>';
      }
    </script>`;

// index.html is archline's; the other builds swap what is not theirs, before any script runs (spec 076 FR-018, FR-024).
// frontline's build also starts from its own entry, so archline's engine in main.tsx stays out of it (spec 075 FR-004).
const SWAPS: Record<string, [string | RegExp, string][]> = {
  productline: [
    ["<title>archline</title>", `<title>productline</title>
    ${SHARED_LINK}`],
    ["/favicon.svg", "/src/icons/productline.svg"],
    [/(<meta name="description" content=")[^"]*/, "$1productline is one app for an event model, its architecture and its screens."],
    ['<meta name="color-scheme" content="light" />', MODE_FIRST],
    ['<div id="root"></div>', modelFrame("productline.v1.ui")],
  ],
  eventline: [
    ['<html lang="en">', '<html lang="en" data-app="eventline">'], // the scope of eventline.css
    ["<title>archline</title>", `<title>eventline</title>
    ${EVENTLINE_LINK}`],
    ["/favicon.svg", "/src/icons/eventline.svg"],
    [/(<meta name="description" content=")[^"]*/, `$1${EVENTLINE_SAYS}`],
    ['<meta name="color-scheme" content="light" />', EVENTLINE_MODE_FIRST],
    ['<div id="root"></div>', modelFrame("eventline.app")],
  ],
  frontline: [
    ['<html lang="en">', '<html lang="en" class="fl">'], // the scope of frontline-parts.css
    ["<title>archline</title>", "<title>frontline</title>"],
    ["/favicon.svg", "/src/icons/frontline.svg"],
    ["/src/main.tsx", "/src/frontline-main.tsx"],
    [/(<meta name="description" content=")[^"]*/, "$1frontline turns an eventline model into screens and covers in red whatever they leave out."],
  ],
};
// "pre", so the swap happens before Vite reads the entry from the page.
function pageSwaps(build: string): Plugin {
  return {
    name: "page-swaps",
    transformIndexHtml: { order: "pre", handler: (html) => (SWAPS[build] ?? []).reduce((page, [from, to]) => page.replace(from, to), html) },
    // public/ is shared, so archline's icon was copied into this build too.
    writeBundle: ({ dir }) => { if (SWAPS[build]) fs.rmSync(path.join(dir!, "favicon.svg")); },
  };
}

// GitHub Pages has no fallback to index.html, so the build writes a copy for every known route (spec 010 FR-010).
function routeCopies(routes: readonly string[]): Plugin {
  let outDir = "";
  return {
    name: "archline-route-copies",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const index = path.join(outDir, "index.html");
      for (const route of routes) {
        const dir = path.join(outDir, route);
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(index, path.join(dir, "index.html"));
      }
    },
  };
}

/**
 * The Vite config. `vite build` is archline's build, `vite build --mode productline` is productline's (spec 071 research R2)
 * `vite build --mode frontline` is frontline's (spec 075) and `vite build --mode eventline` is that of eventline's app (spec 099): the mode picks the base, the route copies, the output folder,
 * the route table and, for frontline, the entry.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (build config, run once per build or dev start)
 * - Complexity: O(1)
 * - Cyclomatic Complexity (CC): 4 counted by hand; target <= 15
 * - Branch Coverage: every mode runs in every app build; build config is not in the node --test lcov; target >= 70%
 * - CRAP Score: 4.0 computed; threshold <= 25
 * - Caching: none
 */
// What the CLI prints, for the docs page, so the page holds no copy of a command (spec 077 FR-002).
const cli = (arg: string) => JSON.stringify(execFileSync(process.execPath, [path.join(frontlineEngine, "bin/frontline-axi.mjs"), arg], { encoding: "utf8" }).trim());

// eventline's engine reads its version from its package.json; the rest of that file, with its measurements, stays out of the page.
const engineVersion: Plugin = {
  name: "engine-version",
  enforce: "pre",
  load: (id) => (id.endsWith("/eventline-axi/package.json") || id === eventline("package.json") ? JSON.stringify({ version: JSON.parse(fs.readFileSync(id, "utf8")).version }) : undefined),
};

// eventline's rules without why and example, which no page shows: "why" links to the docs site. Completion reads a rule's title and the findings its fix,
// and the kernel takes no rule without a why once frontline's rules join them.
// Written from the package on every build, as products/eventline/scripts/build-site.js does for eventline's site.
const shortRules: Plugin = {
  name: "short-rules",
  enforce: "pre",
  load(id) {
    if (!id.endsWith("/eventline-axi/lib/rules/catalogue.js")) return;
    const { BY_ID: _, ...catalogue } = createRequire(import.meta.url)(id);
    const short = JSON.stringify(catalogue, (key, value) => (key === "example" ? undefined : key === "why" ? "See the docs." : value));
    return `const c = ${short};\nc.BY_ID = new Map(c.RULES.map((r) => [r.id, r]));\nmodule.exports = c;`;
  },
};

// Each build's base, route copies and output folder.
const BUILDS = {
  archline: { base: pages.archline, routes: ROUTES, outDir: "dist" },
  productline: { base: pages.productline, routes: PRODUCTLINE_ROUTES, outDir: "dist-productline" },
  frontline: { base: pages.frontline, routes: FRONTLINE_ROUTES, outDir: "dist-frontline" },
  eventline: { base: pages.eventlineApp, routes: EVENTLINE_ROUTES, outDir: "dist-eventline" },
};

// Only where eventline's drawings import it, so that an export.ts of the app is left alone.
const noTextDiagrams: Plugin = {
  name: "no-text-diagrams",
  enforce: "pre",
  resolveId: (id, importer) => (id === "./export" && importer?.endsWith("/eventline-axi/lib/diagram/index.js") ? path.resolve(import.meta.dirname, "src/lib/no-text-diagrams.ts") : undefined),
};

// eventline's timeline, in a chunk of its own: its drawings get a stand-in, and src/lib/timeline.ts the two files, which the package does not export (#478).
const laterTimeline: Plugin = {
  name: "later-timeline",
  enforce: "pre",
  resolveId: (id, importer) => {
    if (/^\.\/timeline(-svg)?$/.test(id) && /\/eventline-axi\/lib\/diagram\/(index|links)\.js$/.test(importer ?? "")) return path.resolve(import.meta.dirname, "src/lib/timeline-stub.ts");
    if (/^eventline-axi\/lib\/diagram\/timeline(-svg)?$/.test(id)) return path.join(path.dirname(createRequire(import.meta.url).resolve("eventline-axi/package.json")), `${id.slice("eventline-axi/".length)}.js`);
  },
};

export default defineConfig(({ mode }) => {
  const build = mode === "productline" || mode === "frontline" || mode === "eventline" ? mode : "archline";
  const { base, routes, outDir } = BUILDS[build];
  return {
    base,
    server: {
      host: "::",
      port: 8080,
    },
    // ArchReference links to archline's .arch docs from both builds (spec 071 FR-050).
    define: { __SITE_BASE__: JSON.stringify(pages.site), __ARCHLINE_BASE__: JSON.stringify(pages.archline), __EVENTLINE_BASE__: JSON.stringify(pages.root), __FRONTLINE_BASE__: JSON.stringify(pages.frontline), ...(build === "frontline" && { __FRONTLINE_HELP__: cli("help"), __FRONTLINE_VERSION__: cli("--version") }) },
    // The manifest lets scripts/check-route-weights.mjs follow each route's chunks (spec 010 SC-007).
    build: { manifest: true, outDir },
    plugins: [engineVersion, shortRules, pageSwaps(build), react(), routeCopies(routes), moduleGraphCheck(build), ...(build === "productline" || build === "eventline" ? [noTextDiagrams, laterTimeline] : [])],
    // The kept files are UMD: prebundled, the dev server reads them as CommonJS, as the build does (spec 074 FR-003).
    optimizeDeps: { include: Object.keys(KEPT) },
    resolve: {
      // The route table comes before "@", which would otherwise take "@/route-table" as a file in src/.
      alias: [
        // archline's workspace imports its own mark; productline's build draws productline's there.
        ...(build === "productline" ? [{ find: /^\.\/Logo$/, replacement: src("components/productline/Logo.tsx") }] : []),
        // The shared parts take their words and the mark from the app they are in (spec 099).
        ...(build === "eventline" ? [
          { find: "@/lib/words", replacement: src("lib/eventline-words.ts") },
          { find: "@/components/productline/Logo", replacement: src("components/eventline/Logo.tsx") },
        ] : []),
        { find: "@/route-table", replacement: src(`route-tables/${build}.tsx`) },
        // What "Copy for your AI" asks each app's own engines (spec 100).
        { find: "@/copy/app", replacement: src(`copy/app-${build}.ts`) },
        { find: "@", replacement: path.resolve(import.meta.dirname, "./src") },
        // One file of each font: the tool library's, on frontline's landing page, is the one eventline's site serves (spec 076 FR-029).
        { find: "eventline-fonts", replacement: eventline("site/assets/fonts") },
        ...Object.entries({ ...KEPT, ...KEPT_DATA }).map(([find, replacement]) => ({ find, replacement })),
      ],
    },
  };
});
