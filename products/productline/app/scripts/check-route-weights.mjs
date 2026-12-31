// Spec 010 SC-007, spec 071 FR-005 and spec 075 FR-017: the compressed JavaScript each route loads, read from the production builds (#276).
// It runs after the builds and fails when a route is over its ceiling: the shared frontend guide's for a public page,
// its own for archline's /app, and the same for productline's / and frontline's /app, which are workspaces too.
import fs from "node:fs";
import { gzipSync } from "node:zlib";

// 200 kB for a public page; a workspace has its own: 285 kB, and 282 kB for archline's /app since its unused message list went (#629).
const CEILING = 200_000;
const APP_CEILING = 285_000;
const ARCHLINE_APP_CEILING = 282_000;
// eventline's app: productline's Model side alone (spec 099).
const EVENTLINE_CEILING = 245_000;
// What productline's page loads after itself for the drawing: the drawing pane and eventline's engine (spec 078 FR-004).
const DRAWING_CEILING = 80_000;
// Completion with its sentences, which the editor asks for at its first focus and the drawing for its search (spec 079 FR-014).
const COMPLETION = "src/lib/completion.ts";
const COMPLETION_CEILING = 14_000;
// The Screens side of a project, on top of eventline's engine, which the drawing loads too (spec 086 FR-016).
const SCREENS = "src/components/productline/ScreensSide.tsx";
const SCREENS_CEILING = 55_000;
// archline's workspace on a project, which the page asks for after itself (spec 091 FR-033).
const ARCHITECTURE = "src/components/productline/ArchitectureSide.tsx";
const ARCHITECTURE_CEILING = 65_000;
// The Context row of Architecture and Screens, which those sides ask for: it counts with the drawing, whose code it uses (spec 091 FR-034).
const WHERE = "src/components/productline/Where.tsx";
// frontline's engine without the Screens side, with which the panel under the drawing finds a name's screen (spec 091 FR-035).
const ON_SCREENS = "src/components/productline/OnScreens.tsx";
const ON_SCREENS_CEILING = 25_000;
// The code for files and zips, asked for when a file is opened, dropped or downloaded (spec 084 FR-043).
const FILES = "src/lib/project-files.ts";
const FILES_CEILING = 5_000;
// eventline's timeline, which the engine asks for when it is first drawn (#478).
const TIMELINE = "src/lib/timeline.ts";
const TIMELINE_CEILING = 6_000;
// Practice with its prompts, asked for when the list or an attempt opens (spec 099, practice PR-012); it shows the drawing's page too.
const PRACTICE = "src/components/eventline/practice-parts.ts";
const PRACTICE_CEILING = 8_000;
// "Copy for your AI": its dialog, tasks and guide, asked for on the press (spec 100 FR-016). frontline has no other dialog, so its own brings the library.
const COPY = "src/copy/CopyDialog.tsx";
const COPY_CEILING = 12_000;
// "Paste the answer" in the same dialog, asked for on its press, in the two apps that take one (#654).
const ANSWER = "src/copy/AnswerPart.tsx";
const ANSWER_CEILING = 8_000;
const FRONTLINE_COPY_CEILING = 26_000;
// productline's landing page and its docs: no engine and no framework (spec 094 FR-004).
const LANDING_CEILING = 10_000;
// The Room, which each of them loads after itself (spec 094 FR-015).
const ROOM_CEILING = 15_000;
const BUILDS = [
  {
    name: "archline",
    dist: "../dist/",
    routes: [
      { route: "/", pages: [], ceiling: CEILING },
      { route: "/docs/<slug>", pages: ["src/pages/Docs.tsx"], ceiling: CEILING },
      { route: "/app", pages: ["src/pages/Index.tsx"], ceiling: ARCHLINE_APP_CEILING },
    ],
  },
  { name: "productline", dist: "../dist-productline/", routes: [{ route: "/", pages: [], ceiling: APP_CEILING }], later: { name: "the drawing", ceiling: DRAWING_CEILING, sides: true } },
  { name: "eventline's app", dist: "../dist-eventline/", routes: [{ route: "/", pages: [], ceiling: EVENTLINE_CEILING }], later: { name: "the drawing", ceiling: DRAWING_CEILING } },
  { name: "the landing page", dist: "../dist-landing/", entry: "index.html", routes: [{ route: "/", pages: [], ceiling: LANDING_CEILING }], room: "room.ts" },
  { name: "productline's docs", dist: "../dist-landing/", entry: "docs/index.html", routes: [{ route: "/docs/", pages: [], ceiling: LANDING_CEILING }], room: "room.ts" },
  { name: "the privacy page", dist: "../dist-landing/", entry: "privacy/index.html", routes: [{ route: "/privacy/", pages: [], ceiling: LANDING_CEILING }] },
  // frontline's / and /docs are public pages that carry the engine; /app is a workspace (spec 075 FR-017, spec 076 FR-019, spec 077 FR-010).
  {
    name: "frontline",
    dist: "../dist-frontline/",
    copy: FRONTLINE_COPY_CEILING,
    routes: [
      { route: "/", pages: [], ceiling: CEILING },
      { route: "/docs", pages: ["src/pages/FrontlineDocs.tsx"], ceiling: CEILING },
      { route: "/app", pages: ["src/pages/Frontline.tsx"], ceiling: APP_CEILING },
    ],
  },
];

/**
 * The chunks a route loads: the given chunks and everything they import statically.
 *
 * # Performance & Risk Budget
 * - Tier: P2 (build check, run once per build)
 * - Complexity: O(C + I) where C, I = chunks and static imports in the manifest
 * - Cyclomatic Complexity (CC): 5 counted by hand (the default parameter counts); target <= 15
 * - Branch Coverage: 85.7% measured (6 of 7, the missing-chunk throw never runs on a good build); target >= 70%
 * - CRAP Score: 5.1 measured; threshold <= 25
 * - Caching: none
 */
function chunksOf(manifest, keys, seen = new Set()) {
  for (const key of keys) {
    if (seen.has(key)) continue;
    if (!manifest[key]) throw new Error(`${key} is not in the build; update BUILDS in scripts/check-route-weights.mjs`);
    seen.add(key);
    chunksOf(manifest, manifest[key].imports ?? [], seen);
  }
  return seen;
}

let over = false;
function report(what, bytes, ceiling) {
  const fits = bytes <= ceiling;
  over ||= !fits;
  console.log(`${what}: ${(bytes / 1000).toFixed(2)} kB of compressed JavaScript (ceiling ${ceiling / 1000} kB)${fits ? "" : " OVER"}`);
}
for (const { name, dist: folder, entry: page, routes, later, room, copy = COPY_CEILING } of BUILDS) {
  const dist = new URL(folder, import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL(".vite/manifest.json", dist), "utf8"));
  const entry = page ?? Object.keys(manifest).find((key) => manifest[key].isEntry);
  // Each file is compressed alone, as it is served; Vite's own report differs by about 1%.
  const gzipped = (key) => gzipSync(fs.readFileSync(new URL(manifest[key].file, dist)), { level: 9 }).length;
  const weigh = (keys) => keys.reduce((sum, key) => sum + gzipped(key), 0);
  for (const { route, pages, ceiling } of routes) report(`${name} ${route}`, weigh([...chunksOf(manifest, [entry, ...pages])]), ceiling);
  if (room) {
    const first = chunksOf(manifest, [entry]);
    if (first.has(room)) throw new Error(`the Room is in ${name}'s own script`);
    report(`${name}, the Room`, weigh([...chunksOf(manifest, [room])].filter((key) => !first.has(key))), ROOM_CEILING);
  }
  // On top of the page that has the button, the last of the routes.
  const { pages } = routes.at(-1);
  if (manifest[COPY]) {
    const there = chunksOf(manifest, [entry, ...pages]);
    const dialog = chunksOf(manifest, [COPY]);
    report(`${name}, the copy for an AI`, weigh([...dialog].filter((key) => !there.has(key))), copy);
    if (manifest[ANSWER]) report(`${name}, the answer of an AI`, weigh([...chunksOf(manifest, [ANSWER])].filter((key) => !there.has(key) && !dialog.has(key))), ANSWER_CEILING);
  }
  if (later) {
    // Every chunk the page can still ask for, so a new one counts too.
    const first = chunksOf(manifest, [entry]);
    const asked = [...first].flatMap((key) => manifest[key].dynamicImports ?? []).filter((key) => ![SCREENS, ARCHITECTURE, FILES, PRACTICE, COPY].includes(key));
    if (!asked.length) throw new Error(`${name} loads nothing later; ${later.name} is in the page's own script`);
    const completion = [...chunksOf(manifest, [COMPLETION])].filter((key) => !first.has(key));
    const drawing = [...chunksOf(manifest, later.sides ? [...asked, WHERE] : asked)].filter((key) => !first.has(key) && !completion.includes(key));
    const after = (key) => weigh([...chunksOf(manifest, [key])].filter((k) => ![...first, ...completion, ...drawing].includes(k)));
    report(`${name}, completion`, weigh(completion), COMPLETION_CEILING);
    report(`${name}, ${later.name}`, weigh(drawing), later.ceiling);
    if (later.sides) {
      report(`${name}, Screens`, after(SCREENS), SCREENS_CEILING);
      report(`${name}, Architecture`, after(ARCHITECTURE), ARCHITECTURE_CEILING);
      report(`${name}, a name's screen`, after(ON_SCREENS), ON_SCREENS_CEILING);
    }
    report(`${name}, the timeline`, after(TIMELINE), TIMELINE_CEILING);
    if (manifest[PRACTICE]) report(`${name}, practice`, after(PRACTICE), PRACTICE_CEILING);
    report(`${name}, project files`, after(FILES), FILES_CEILING);
  }
}
if (over) {
  console.error("A route loads more compressed JavaScript than its ceiling (spec 010 SC-007, spec 071 FR-005).");
  process.exit(1);
}
