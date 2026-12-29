import { expect, type Page } from "@playwright/test";

// The scenes of the pixel checks (spec 010 FR-018 and the plan's scene table), shared by the Dyad capture and the compare.
// Paths are relative, so the same steps run at Dyad's root and below the archline address.

export const VIEWPORTS = [
  ["desktop", 1440, 900],
  ["phone", 390, 844],
] as const;

export type Viewport = (typeof VIEWPORTS)[number];

/**
 * Content hidden in the Dyad comparison. It is hidden with CSS rather than masked, so what is drawn over it (a drawer, a
 * dialog, a flyout) is still compared, and only the content itself, never its box, so the layout is compared too.
 */
export interface Mask {
  /** A CSS selector, the same in both builds. */
  selector: string;
  /** Why this content may differ from Dyad, as listed under Pixel check masks in the spec. */
  reason: string;
  /** How it is hidden; display: none for content only archline has, which would move what follows. */
  css?: string;
  /** The one viewport the mask applies to; every viewport when absent. */
  viewport?: Viewport[0];
}

export interface Scene {
  name: string;
  /** Brings the page to the state captured. */
  open(page: Page, viewport: Viewport): Promise<void>;
  /** Content hidden in the Dyad comparison; the archline reference of the scene pins it. */
  masks: Mask[];
}

// Each mask is listed under Pixel check masks in spec 010, with the spec 009 Appendix B items it shows.
const DIAGRAM: Mask[] = [
  { selector: '[data-testid="diagram"]', reason: "the diagram (decision 10)" },
  { selector: '[data-testid="minimap"]', reason: "the minimap of the diagram (decision 10)" },
];
const TRACE_NODES: Mask[] = [
  { selector: '[data-testid="node-list"]', reason: "the Trace panel's node list, which holds the engine's nodes" },
  { selector: "#nodes-heading > span", reason: "the Trace panel's node count" },
];
const TIMELINE: Mask = {
  selector: '[data-testid="timeline"], [data-testid="timeline"] *, [data-testid="timeline"] ~ div, [data-testid="timeline"] ~ div *',
  reason: "the Timeline entries, which list the nodes each change added and removed, and the line under them, which they move",
};
const METRICS: Mask = {
  selector: "[data-testid=metrics-panel] dl > div:is(:nth-child(5), :nth-child(7)) dd",
  reason: "the Services and Components counts, which count the engine's nodes",
};
// The header's box is still compared; on a phone its controls differ, because archline moves the style toggles into the Document menu (#285).
const HEADER: Mask = { selector: "header > *", reason: "the header's controls on a phone, which fit the screen in archline (#285)", viewport: "phone" };
// Dyad's text boxes have a fixed height. The panel is laid out as Dyad's for the comparison, so all of it is still compared.
const TEXT_HEIGHT: Mask = {
  selector: '[role="tabpanel"]:has([data-testid="import-panel"], [data-testid="arch-panel"]), [data-testid="import-panel"], [data-testid="arch-panel"], :has(> textarea)',
  reason: "the height of the text boxes, which fill the panel in archline",
  css: "min-height: 0; display: block",
};
const LIVE_DRAWING: Mask = { selector: '[data-testid="live-drawing"]', reason: "the landing drawing (decision 10)" };
// Without the line the page lays out as Dyad's, whose diagram has one direction (spec 097).
const ON_A_PHONE: Mask = { selector: "#on-a-phone", reason: "the line on the diagram on a phone, which only archline has", css: "display: none" };
const DRAWING: Mask = { selector: '[data-testid="doc-drawing"]', reason: "the docs drawings (decision 10)" };
// Rules archline's engine has and Dyad's lacks (spec 009 B8, B12, B14, B16); without them the page lays out as Dyad's.
const NEW_RULES: Mask = {
  selector: "#name-ambiguous, #event-unrecorded, #read-model-unfed, #relay-unwritten",
  reason: "the rules only archline's engine has",
  css: "display: none",
};
// Without the two links the footer lays out as Dyad's; site.spec.ts checks that they are there.
const POINTERS: Mask = {
  selector: 'footer a[href="https://bytesbybrandon.github.io/productline/frontline/"], footer a[href="https://bytesbybrandon.github.io/productline/app/"]',
  reason: "the footer's links to frontline and productline, which only archline has",
  css: "display: none",
};

// The scenes that differ from Dyad by decision (specs 091 and 097) and why, as listed in spec 010.
// archline's own reference still pins all of each.
const PANEL = "the panel beside the diagram is the Model tab, whose text the diagram follows, where Dyad's has the Import model button";
const PANEL_AND_PHONE = `${PANEL}; on a phone the diagram goes from the top down, with its legend in a row above it and without Snap and Auto-layout`;
const TAB_NAME = "the first tab is called Model and has the icon of a text, where Dyad's is called Import model";
const WITHOUT_DYAD: Record<string, string> = {
  "docs-arch-language": "the page says that the diagram follows the text, where Dyad's says to press Apply",
  "docs-getting-started": "the page says that the diagram follows the model's text, where Dyad's says to import it",
  "workspace-tab-arch": "the Arch tab has no Apply, Discard and Applied, which Dyad's has",
  "workspace-tab-model": PANEL,
  "workspace-baseline": PANEL_AND_PHONE,
  "workspace-twitter-pure": PANEL_AND_PHONE,
  "workspace-tab-trace": PANEL_AND_PHONE,
  "workspace-tab-timeline": PANEL_AND_PHONE,
  "workspace-tab-metrics": PANEL_AND_PHONE,
  "workspace-tab-load": TAB_NAME,
  "workspace-tab-services": TAB_NAME,
  "workspace-tab-data": TAB_NAME,
};
export const comparedWithDyad = (scene: Scene) => !(scene.name in WITHOUT_DYAD);

const DOCS = ["getting-started", "reading-the-diagram", "loads", "arch-language", "rules"];
const LEFT_TABS = ["Model", "Arch", "Load", "Services", "Data"];
const RIGHT_TABS = ["Trace", "Timeline", "Metrics"];
// The docs page as the dev server and the production build name it (error-screen.spec.ts).
const DOCS_CODE = /\/pages\/Docs\.tsx|\/assets\/Docs-/;

const phone = (viewport: Viewport) => viewport[0] === "phone";

async function landing(page: Page) {
  await page.goto("./");
  await expect(page.getByTestId("live-drawing")).toBeVisible();
}

async function workspace(page: Page) {
  await page.goto("./app");
  await expect(page.getByTestId("diagram")).toBeVisible();
}

/**
 * Dyad's header runs off a phone screen, so clicks there and in the drawers scroll the page under it sideways (#285);
 * this scrolls it back, so the rest of the page is compared. archline's page never scrolls sideways.
 */
const unscroll = (page: Page) => page.evaluate(() => (document.querySelector("header")!.parentElement!.scrollLeft = 0));

/** Opens the drawer that holds the tab, as a phone needs, and the tab. */
async function openTab(page: Page, viewport: Viewport, tab: string) {
  const left = LEFT_TABS.includes(tab);
  if (phone(viewport)) {
    const toggle = page.getByRole("button", { name: left ? "Show design panel" : "Show trace panel" });
    if (await toggle.isVisible()) await toggle.click();
  }
  await page.getByRole("tab", { name: tab === "Model" ? /^(Import model|Model)$/ : tab, exact: true }).click();
  if (phone(viewport)) await unscroll(page);
}

async function twitterPure(page: Page, viewport: Viewport) {
  await workspace(page);
  await openTab(page, viewport, "Model");
  await page.getByRole("button", { name: "Load", exact: true }).click();
  // Dyad's build, for a new capture, imports with a button.
  const press = page.getByRole("button", { name: "Import model" });
  if (await press.isVisible()) await press.click();
  await expect(page.getByTestId("source-name")).toHaveText("twitter-pure");
  const radio = page.getByRole("radio", { name: "Microservices" });
  if (await radio.isVisible()) {
    await radio.click();
    await unscroll(page);
  } else {
    await page.getByRole("button", { name: "Document menu" }).click();
    await page.getByRole("menuitemradio", { name: "Microservices" }).click();
    // While the menu closes, the rest of the page is hidden from the accessibility tree, so openTab would miss its toggle.
    await expect(page.getByRole("menu")).toBeHidden();
  }
  await expect(page.getByTestId("style-label")).toContainText(/microservices/i);
}

export const SCENES: Scene[] = [
  { name: "landing", open: landing, masks: [LIVE_DRAWING, POINTERS] },
  {
    name: "landing-zone",
    open: async (page) => {
      await landing(page);
      await page.getByRole("button", { name: "survive losing a zone" }).click();
      await expect(page.getByRole("button", { name: "survive losing a zone" })).toHaveAttribute("aria-pressed", "true");
    },
    masks: [LIVE_DRAWING, POINTERS],
  },
  ...DOCS.map((slug) => ({
    name: `docs-${slug}`,
    open: async (page: Page) => {
      await page.goto(`./docs/${slug}`);
      await expect(page.getByTestId("doc-title-block")).toBeVisible();
    },
    masks: [POINTERS, ...(slug === "reading-the-diagram" ? [DRAWING, ON_A_PHONE] : slug === "loads" ? [DRAWING] : slug === "rules" ? [NEW_RULES] : [])],
  })),
  {
    name: "not-found",
    open: async (page) => {
      await landing(page);
      await page.evaluate(() => {
        history.pushState(null, "", "nowhere");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    },
    masks: [],
  },
  { name: "workspace-baseline", open: workspace, masks: [...DIAGRAM, HEADER, TEXT_HEIGHT] },
  { name: "workspace-twitter-pure", open: twitterPure, masks: [...DIAGRAM, ...TRACE_NODES, HEADER, TEXT_HEIGHT] },
  ...[...LEFT_TABS, ...RIGHT_TABS].map((tab) => ({
    name: `workspace-tab-${tab.toLowerCase().replace(/ /g, "-")}`,
    open: async (page: Page, viewport: Viewport) => {
      await twitterPure(page, viewport);
      await openTab(page, viewport, tab);
    },
    masks: [...DIAGRAM, ...TRACE_NODES, TIMELINE, METRICS, HEADER, TEXT_HEIGHT],
  })),
  {
    name: "workspace-statements",
    open: async (page, viewport) => {
      await twitterPure(page, viewport);
      await openTab(page, viewport, "Arch");
      await page.getByTestId("arch-reference-open").click();
      await expect(page.getByTestId("arch-reference")).toBeVisible();
    },
    masks: [...DIAGRAM, ...TRACE_NODES, HEADER, TEXT_HEIGHT],
  },
  {
    name: "workspace-share",
    open: async (page, viewport) => {
      // Without a clipboard the app shows the link to copy by hand, every time.
      await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
      await workspace(page);
      if (phone(viewport)) {
        await page.getByRole("button", { name: "Document menu" }).click();
        await page.getByRole("menuitem", { name: "Copy share link" }).click();
      } else {
        await page.getByRole("button", { name: "Share link" }).click();
      }
      await expect(page.getByRole("dialog")).toBeVisible();
    },
    masks: [
      ...DIAGRAM,
      HEADER,
      TEXT_HEIGHT,
      {
        selector: '[data-testid="share-url"]',
        reason: "the share link's text, which holds the format 7 document (spec 009 US5) below the archline address (FR-009)",
        css: "color: transparent; -webkit-text-fill-color: transparent",
      },
      { selector: '[data-testid="share-url"]::selection', reason: "the selection behind the share link's text, as long as the text", css: "background: transparent" },
    ],
  },
  {
    name: "error-screen",
    open: async (page) => {
      await landing(page);
      await page.route(DOCS_CODE, (route) => route.abort());
      await page.getByRole("link", { name: "Read the docs" }).click();
      await expect(page.getByRole("alert")).toContainText("Something went wrong.");
    },
    masks: [],
  },
];
