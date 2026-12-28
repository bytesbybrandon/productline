import fs from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_ARCH, DOC_VERSION, decodeDocument, encodeDocument, encodeShare, importEventlineDsl, webDocumentStore, type ArchDocument } from "archline-axi";
import eventline from "eventline-axi/parser";
import { settled } from "../e2e/settled";
import { MODEL_KEY, billing, modelText, nodeNamed, openProjects, projectId, record, rowNames, seed, storage, stored, undoButton } from "./helpers";

// Spec 069 User Story 3: the design saved in archline's app, brought into productline.
const { parse } = eventline;
const KEY = "archline.document";
const ARCH = `${DEFAULT_ARCH}cache OverdueInvoices redis ttl 5m\n`;
const positions = { "el:read-model:billing.overdueinvoices": { x: 640, y: 220 } };
const changes = { nodesAdded: [], nodesRemoved: [], nodesChanged: [], groupsAdded: [], groupsRemoved: [], edgesAdded: 0, edgesRemoved: 0, edgesChanged: 0 };
const history = [{ id: "e1", at: "2026-12-01T10:00:00.000Z", name: "First", summary: null, lines: { added: [], removed: [] }, changes }];
const source = importEventlineDsl(billing, { parse, name: "billing.dsl" }).value!.source;
const read = (fields: object) => decodeDocument(JSON.stringify({ version: DOC_VERSION, positions: {}, history: [], ...fields }), { parse }).value!;
/** What archline's own store writes, its revision in front included. */
function savedByArchline(doc: ArchDocument, rev = 1) {
  let raw = "";
  webDocumentStore(() => ({ setItem: (_: string, text: string) => void (raw = text) }) as unknown as Storage).save(KEY, doc, rev);
  return raw;
}
const made = read({ arch: ARCH, source, positions, history });
const design = savedByArchline(made);
const untouched = savedByArchline(read({ arch: DEFAULT_ARCH, source: null }));
const { archline } = JSON.parse(fs.readFileSync(new URL("../../../../pages.json", import.meta.url), "utf8"));
const broken = JSON.stringify({ version: 6, arch: "", source: null, positions: {}, history: [{ id: "x" }] });

const report = (page: Page) => page.getByTestId("file-report");
const message = (page: Page) => page.locator("[data-sonner-toast]").first();
const offer = (page: Page) => page.getByRole("menuitem", { name: /^Bring in .* from archline$/ });
const put = (page: Page, raw: string) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, raw]);
const kept = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const count = async (page: Page) => Object.keys(await storage(page)).filter((k) => k.startsWith(MODEL_KEY)).length;
/** Opens the menu and takes the offer. */
async function take(page: Page) {
  await openProjects(page);
  await offer(page).click();
}
/** From here on the storage takes no key that `refused` matches. */
const fill = (page: Page, refused: string) =>
  page.evaluate((pattern) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (new RegExp(pattern).test(k)) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  }, refused);

test("3.1, 3.2 and 3.5: the design becomes a project with every part, and the offer is gone until archline changes it", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await seed(page, [record("a", "system Other {}\n")], "#project=a");
  await put(page, design);
  await openProjects(page);
  await expect(offer(page)).toHaveText("Bring in BillingPlatform from archline");
  expect(asked.filter((u) => /project-files/.test(u))).toEqual([]);
  await offer(page).click();

  await expect(nodeNamed(page, "OverdueInvoices")).toBeVisible();
  await expect(message(page)).toContainText("BillingPlatform opened as a new project.");
  await expect(page.getByRole("button", { name: "Architecture", pressed: true })).toBeFocused();
  const id = await projectId(page);
  expect(id).not.toBe("a");
  expect(await stored(page, id)).toMatchObject({ name: "BillingPlatform", text: billing, project: { architecture: { on: true, text: ARCH, positions, timeline: history } } });
  expect(await kept(page)).toBe(design);

  await openProjects(page);
  await expect(offer(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await put(page, savedByArchline(made, 2));
  await openProjects(page);
  await expect(offer(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await put(page, design.replace("ttl 5m", "ttl 9m"));
  await openProjects(page);
  await expect(offer(page)).toBeVisible();
});

test("a design that archline's own app saved comes in, and stays there as it was", async ({ page }) => {
  await page.goto(`${archline}app/#m=${encodeShare(made)}`);
  await expect.poll(() => kept(page)).toMatch(/^\{"rev":\d+,/);
  const raw = await kept(page);
  await page.goto(".");
  await take(page);
  await expect(message(page)).toContainText("BillingPlatform opened as a new project.");
  await expect(nodeNamed(page, "OverdueInvoices")).toBeVisible();
  expect((await stored(page, await projectId(page))).project.architecture).toMatchObject({ on: true, text: ARCH, positions });
  expect(await kept(page)).toBe(raw);
});

test("3.3: with the same model on screen, the design is added to it as one step that undo takes back", async ({ page }) => {
  await seed(page, [record("a", "system Billing {}\n")], "#project=a");
  await put(page, design);
  // Typed just before, so the match is with what is on screen and not with what was saved.
  await modelText(page).fill(billing);
  await take(page);
  await expect(message(page)).toContainText("The design from archline is now in a.");
  await expect(nodeNamed(page, "OverdueInvoices")).toBeVisible();
  await expect(page).toHaveURL(/#project=a&side=architecture$/);
  expect((await stored(page, "a")).project.architecture).toMatchObject({ on: true, text: ARCH, positions, timeline: history });
  expect(await count(page)).toBe(1);
  await undoButton(page).click();
  await expect.poll(async () => (await stored(page, "a")).project?.architecture).toBeUndefined();
  await expect(modelText(page)).toHaveValue(billing);
  expect(await kept(page)).toBe(design);
});

test("an Architecture that was only turned on takes the design's text, and the drawing follows it", async ({ page }) => {
  await seed(page, [record("a", billing, { project: { v: 1, architecture: { on: true, rev: 1, text: DEFAULT_ARCH } } })], "#project=a&side=architecture");
  await expect(nodeNamed(page, "OverdueInvoices")).toBeVisible();
  await put(page, design);
  await take(page);
  await expect(message(page)).toContainText("The design from archline is now in a.");
  await expect.poll(async () => (await stored(page, "a")).project.architecture.text).toBe(ARCH);
  await undoButton(page).click();
  await expect.poll(async () => (await stored(page, "a")).project.architecture.text).toBe(DEFAULT_ARCH);
});

test("no design, an untouched one, or a menu that is already open shows no offer and moves nothing", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await openProjects(page);
  await settled(page);
  const row = page.getByTestId("project-row").first();
  const at = await row.boundingBox();
  await expect(offer(page)).toHaveCount(0);
  await put(page, design);
  await page.waitForTimeout(500);
  await expect(offer(page)).toHaveCount(0);
  expect(await row.boundingBox()).toEqual(at);
  await page.keyboard.press("Escape");
  await put(page, untouched);
  await openProjects(page);
  await expect(offer(page)).toHaveCount(0);
});

test("the offer is in the menu's first frame, so no entry moves later and the focus stays", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await put(page, design);
  await page.evaluate(() => {
    const w = window as unknown as { seen: { offer: boolean; focus: string | undefined }[] };
    w.seen = [];
    const look = () => {
      const list = document.querySelector("[data-testid=projects-list]");
      if (list) w.seen.push({ offer: /from archline/.test(list.textContent!), focus: document.activeElement?.textContent ?? undefined });
      requestAnimationFrame(look);
    };
    look();
  });
  await openProjects(page);
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => (window as unknown as { seen: { offer: boolean; focus: string | undefined }[] }).seen);
  expect(seen.length).toBeGreaterThan(1);
  expect(seen.every((s) => s.offer)).toBe(true);
  expect(seen.filter((s) => /from archline/.test(s.focus ?? "") && !/New project/.test(s.focus ?? ""))).toEqual([]);
});

test("3.6: a design archline cannot open says why, creates nothing and can be downloaded", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  const raw = `{"rev":7,${broken.slice(1)}`;
  await put(page, raw);
  await take(page);
  await expect(report(page)).toContainText("The design was not brought in");
  await expect(report(page).getByRole("listitem")).toContainText("version");
  const [file] = await Promise.all([page.waitForEvent("download"), report(page).getByRole("button", { name: "Download" }).click()]);
  expect(file.suggestedFilename()).toBe("archline.json");
  expect(fs.readFileSync(await file.path(), "utf8")).toBe(broken);
  expect(await count(page)).toBe(1);
  expect(await kept(page)).toBe(raw);
  await settled(page);
  expect((await new AxeBuilder({ page }).include("[data-testid=file-report]").analyze()).violations).toEqual([]);
});

test("a design that is gone when its offer is pressed says so", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await put(page, design);
  await openProjects(page);
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  await offer(page).click();
  await expect(report(page)).toContainText("It is no longer in this browser.");
  expect(await count(page)).toBe(1);
});

for (const [what, refused] of [["nothing", "."], ["the project but not the mark", "^productline\\.v1\\.meta$"], ["the mark but not the project", "^eventline\\.app\\.v1\\.model\\."]]) {
  test(`a storage that takes ${what}: pressed twice, no copy is made and archline's design stays byte for byte`, async ({ page }) => {
    await seed(page, [record("a", "system Other {}\n")], "#project=a");
    await put(page, design);
    await fill(page, refused);
    for (let press = 0; press < 2; press++) {
      await take(page);
      await expect(report(page)).toContainText("Nothing was changed: browser storage is full or blocked.");
      await expect(report(page).getByRole("button", { name: "Download" })).toHaveCount(0);
      await report(page).getByRole("button", { name: "OK" }).click();
      expect(await count(page)).toBe(1);
      expect(await kept(page)).toBe(design);
    }
    await expect(modelText(page)).toHaveValue("system Other {}\n");
  });
}

test("text on screen that could not be saved is not replaced by the design", async ({ page }) => {
  await seed(page, [record("a", "system Other {}\n")], "#project=a");
  await put(page, design);
  await fill(page, ".");
  await modelText(page).fill("system Typed {}\n");
  await take(page);
  await expect(report(page)).toContainText("What is on screen is not saved");
  await report(page).getByRole("button", { name: "OK" }).click();
  await expect(modelText(page)).toHaveValue("system Typed {}\n");
  expect(await kept(page)).toBe(design);
});

test("when the code for it does not load, the page says so and the offer stays", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await put(page, design);
  await page.route(/project-files/, (r) => r.abort());
  await take(page);
  await expect(message(page)).toContainText("The design was not brought in.");
  await openProjects(page);
  await expect(offer(page)).toBeVisible();
  expect(await rowNames(page)).toEqual(["a"]);
});

for (const mode of ["dark", "light"]) {
  test(`the offer fits a phone and has no axe violation in ${mode} mode`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode);
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, [record("a", billing)], "#project=a");
    // seed empties the storage, and the mode is read as the page starts.
    await put(page, design.replaceAll("BillingPlatform", "B".repeat(80)));
    const list = await openProjects(page);
    await expect(offer(page)).toBeVisible();
    const [box, item] = [(await list.boundingBox())!, (await offer(page).boundingBox())!];
    expect(item.x + item.width).toBeLessThanOrEqual(box.x + box.width);
    expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await settled(page);
    expect((await new AxeBuilder({ page }).include("[data-testid=projects-list]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  });
}
