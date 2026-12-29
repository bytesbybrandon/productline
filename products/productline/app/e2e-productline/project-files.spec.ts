import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_ARCH, DOC_VERSION, decodeDocument, encodeDocument, importEventlineDsl } from "archline-axi";
import eventline from "eventline-axi/parser";
import { MODEL_KEY, billing, modelText, nodes, openProjects, projectId, record, rowNames, seed, storage, stored, undoButton } from "./helpers";

// Spec 084 User Stories 3 and 4: projects as files, out and in, and the export of all of them.
const { parse } = eventline;
const bin = (name: string) => fileURLToPath(new URL(`../../../${name}`, import.meta.url));
const ARCH = { on: true, rev: 1, text: `${DEFAULT_ARCH}cache OverdueInvoices redis ttl 5m\n`, positions: { "el:read-model:billing.overdueinvoices": { x: 640, y: 220 } }, timeline: [] };
const withArch = { project: { v: 1, architecture: ARCH } };
const report = (page: Page) => page.getByTestId("file-report");
const message = (page: Page) => page.locator("[data-sonner-toast]").first();
const all = async (page: Page) => Object.entries(await storage(page)).filter(([k]) => k.startsWith(MODEL_KEY)).map(([, v]) => JSON.parse(v as string));

interface File { name: string; text: string }
async function download(page: Page, item: string | RegExp) {
  const list = await openProjects(page);
  const [file] = await Promise.all([page.waitForEvent("download"), list.getByRole("menuitem", { name: item }).click()]);
  return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}
/** The files of a zip whose parts are stored as they are. */
function unzip(b: Buffer): File[] {
  const files: File[] = [];
  for (let at = 0; b.readUInt32LE(at) === 0x04034b50; ) {
    const [size, name, extra] = [b.readUInt32LE(at + 18), b.readUInt16LE(at + 26), b.readUInt16LE(at + 28)];
    const from = at + 30 + name + extra;
    files.push({ name: b.toString("utf8", at + 30, at + 30 + name), text: b.toString("utf8", from, from + size) });
    at = from + size;
  }
  return files;
}
const pick = (page: Page, files: { name: string; text: string | Buffer }[]) =>
  page.getByTestId("open-files").setInputFiles(files.map((f) => ({ name: f.name, mimeType: "application/octet-stream", buffer: Buffer.from(f.text) })));
const drop = (page: Page, files: File[], events = ["dragover", "drop"]) =>
  page.evaluate(
    ([list, names]) => {
      const data = new DataTransfer();
      for (const f of list) data.items.add(new File([f.text], f.name));
      for (const name of names) document.body.dispatchEvent(new DragEvent(name, { dataTransfer: data, bubbles: true, cancelable: true }));
    },
    [files, events] as const,
  );

test("3.1: the project file holds every part, a hidden Architecture included, and opens as a new project", async ({ page }) => {
  const hidden = { project: { v: 1, architecture: { ...ARCH, on: false } } };
  await seed(page, [record("a", billing, { name: "Über Straße", ...hidden })], "#project=a");
  const file = await download(page, "Download project file");
  expect(file.name).toBe("Über Straße.productline.json");
  await pick(page, [{ name: file.name, text: file.bytes }]);
  await expect(page).not.toHaveURL(/#project=a$/);
  await expect(message(page)).toContainText("Über Straße opened as a new project.");
  const id = await projectId(page);
  expect(await stored(page, id)).toMatchObject({ name: "Über Straße", text: billing, ...hidden });
  expect(await all(page)).toHaveLength(2);
});

test("S7: a project file over 1 MB opens again as it was, and one over 16 MB is refused", async ({ page }) => {
  // Hidden, so the page does not draw 1.5 MB.
  const large = { project: { v: 1, architecture: { ...ARCH, on: false, text: ARCH.text + '// "a" \\ "b"\n'.repeat(100_000) } } };
  await seed(page, [record("a", billing, { name: "Large", ...large })], "#project=a");
  const file = await download(page, "Download project file");
  expect(file.bytes.length).toBeGreaterThan(1_500_000);
  await pick(page, [{ name: file.name, text: file.bytes }]);
  await expect(message(page)).toContainText("Large opened as a new project.");
  const opened = await stored(page, await projectId(page));
  expect(opened.id).not.toBe("a");
  expect(opened.text === billing && JSON.stringify(opened.project) === JSON.stringify(large.project)).toBe(true);
  await pick(page, [{ name: "huge.json", text: Buffer.alloc(16 * 1024 * 1024 + 1, " ") }]);
  await expect(report(page)).toContainText("huge.json: it is over 16 MB");
});

test("3.2, 3.3 and SC-005: the text files are read by both command-line tools", async ({ page }, info) => {
  await seed(page, [record("a", billing, { name: "Über" }), record("b", billing, { name: "Über", ...withArch })], "#project=a");
  const one = await download(page, "Download text files");
  expect([one.name, one.bytes.toString()]).toEqual(["Über.dsl", billing]);

  await page.evaluate(() => (location.hash = "#project=b"));
  await expect(nodes(page).first().or(page.getByTestId("side-switch").first())).toBeVisible();
  const two = await download(page, "Download text files");
  expect(two.name).toBe("Über.zip");
  const files = unzip(two.bytes);
  expect(files).toEqual([{ name: "Über.dsl", text: billing }, { name: "Über.arch", text: ARCH.text }]);
  const dir = info.outputPath("text");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, f.name), f.text);
  const run = (tool: string, ...args: string[]) => execFileSync(process.execPath, [bin(tool), ...args], { encoding: "utf8", cwd: dir });
  run("eventline/bin/eventline-axi", "validate", "Über.dsl");
  run("archline/bin/archline-axi.mjs", "check", "Über.dsl");
});

test("3.4 to 3.6: dropped files open together, the last one on screen, and each bad one is named with its reason", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  const before = await stored(page, "a");
  await drop(page, [{ name: "x", text: "" }], ["dragover"]);
  await expect(page.locator(".dropping")).toHaveText("Drop project files, or .dsl and .arch files, to open them as new projects");
  await drop(page, [
    { name: "one.dsl", text: "\uFEFFsystem One {}\r\n" }, { name: "shop.arch", text: ARCH.text }, { name: "photo.png", text: "a\0b" }, { name: "empty.dsl", text: "" },
    { name: "notes.txt", text: "x" }, { name: "lone.arch", text: "arch 1\n" }, { name: "big.dsl", text: "x".repeat(1024 * 1024 + 1) }, { name: "old.json", text: '{"version":1}' }, { name: "shop.dsl", text: billing },
  ]);
  await expect(report(page)).toContainText("6 files were not opened");
  const lines = await report(page).getByRole("listitem").allTextContents();
  expect(lines.slice(0, 5)).toEqual([
    "photo.png: it is not text", "empty.dsl: it is empty", "big.dsl: it is over 1 MB",
    "notes.txt: it is not a project file, a .dsl or .arch file, or archline's file", "lone.arch: a .arch file opens with the .dsl file of the same name",
  ]);
  expect(lines[5]).toMatch(/^old\.json: /);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.locator(".dropping")).toHaveCount(0);
  await expect(page.getByTestId("project-name")).toHaveText("shop");
  expect((await stored(page, await projectId(page))).project.architecture).toMatchObject({ on: true, text: ARCH.text });
  expect((await all(page)).find((m) => m.name === "one").text).toBe("system One {}\n");
  expect(await stored(page, "a")).toEqual(before);
});

test("dragged text is left to the editor", async ({ page }) => {
  await page.goto("./");
  const taken = await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "words");
    return !document.body.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  expect(taken).toBe(false);
  await expect(page.locator(".dropping")).toHaveCount(0);
});

test("3.7: archline's exported file becomes a project with Architecture on", async ({ page }) => {
  await page.goto("./");
  const source = importEventlineDsl(billing, { parse, name: "billing.dsl" }).value!.source;
  const doc = decodeDocument(JSON.stringify({ version: DOC_VERSION, arch: ARCH.text, source, positions: ARCH.positions, history: [] }), { parse }).value!;
  await pick(page, [{ name: "archline.json", text: encodeDocument(doc) }]);
  expect((await stored(page, await projectId(page))).project.architecture).toMatchObject({ on: true, text: ARCH.text, positions: ARCH.positions });
});

const fill = (page: Page) => page.evaluate(() => (Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }));

test("3.8 and 4.4: with full storage, a download and the export hold what is on screen, and no file is opened over it", async ({ page }) => {
  await seed(page, [record("a", billing, { name: "Bills" }), record("b", "system Other {}\n")], "#project=a");
  await fill(page);
  const typed = `${billing}// only here\n`;
  await modelText(page).fill(typed);
  // Before any download: after one the person has a file, and may go on (issue 364).
  await pick(page, [{ name: "new.dsl", text: "system New {}\n" }]);
  await expect(report(page)).toContainText("What is on screen is not saved");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(modelText(page)).toHaveValue(typed);

  expect(JSON.parse((await download(page, "Download project file")).bytes.toString()).text).toBe(typed);
  expect((await download(page, "Download text files")).bytes.toString()).toBe(typed);
  const files = unzip((await download(page, /^Export all/)).bytes);
  expect(files.filter((f) => f.name.startsWith("text/")).map((f) => f.text).sort()).toEqual([typed, "system Other {}\n"].sort());
});

test("FR-025: files that full storage cannot keep are named", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (v.includes("system Two")) throw new DOMException("full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await pick(page, [{ name: "one.dsl", text: "system One {}\n" }, { name: "two.dsl", text: "system Two {}\n" }]);
  await expect(report(page).getByRole("listitem")).toHaveText(["two.dsl: browser storage is full or blocked"]);
  await expect(modelText(page)).toHaveValue("system One {}\n");
});

test("4.1 to 4.3 and SC-004: export all, an empty browser, and its project files bring every project back", async ({ page }) => {
  const records = [
    record("a", billing, { name: "Shop", ...withArch }), record("b", "system A {}\n", { name: "shop" }), record("c", "", { name: "注文" }),
    record("d", billing, { name: "Try", practice: { status: "finished", history: ["mine"] } }),
  ];
  await seed(page, records, "#project=a");
  const list = await openProjects(page);
  await expect(list.getByRole("menuitem", { name: /^Export all/ })).toContainText("Not exported yet");
  await page.keyboard.press("Escape");
  const out = await download(page, /^Export all/);
  expect(out.name).toBe("productline-projects.zip");
  const files = unzip(out.bytes);
  expect(new Set(files.map((f) => f.name.toLowerCase())).size).toBe(files.length);
  expect(out.bytes.toString()).not.toContain("mine");
  await expect((await openProjects(page)).getByRole("menuitem", { name: /^Export all/ })).toContainText(/Last export: .*\d{4}/);
  await page.keyboard.press("Escape");

  await seed(page, []);
  await pick(page, files.filter((f) => f.name.startsWith("projects/")).map((f) => ({ ...f, name: f.name.slice(9) })));
  await expect(message(page)).toContainText("4 projects opened.");
  const parts = (rs: Record<string, unknown>[]) => rs.map(({ name, text, project }) => JSON.stringify({ name, text, project })).sort();
  expect(parts(await all(page))).toEqual(parts(records));
  await openProjects(page);
  expect(await rowNames(page)).toHaveLength(4);
});

test("4.5: a project this version cannot read is exported as it is stored, and named", async ({ page }) => {
  const project = { v: 2, architecture: { on: true, text: "later" } };
  await seed(page, [record("a", billing, { name: "Newer", project }), record("b", billing, { name: "Fine" })], "#project=b");
  const files = unzip((await download(page, /^Export all/)).bytes);
  await expect(report(page).getByRole("listitem")).toHaveText(["Newer"]);
  expect(JSON.parse(files.find((f) => f.name === "projects/Newer.productline.json")!.text).project).toEqual(project);
  expect(files.find((f) => f.name === "text/Newer.dsl")!.text).toBe(billing);
  expect(files.some((f) => f.name === "text/Newer.arch")).toBe(false);
});

test("4.6: with no saved project, Export all is off and says why", async ({ page }) => {
  await seed(page, []);
  const item = (await openProjects(page)).getByRole("menuitem", { name: "Export all: no saved projects" });
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await item.click({ force: true });
  await expect(item).toBeVisible();
});

test("FR-035: when the export fails, it says so and the date stays", async ({ page }) => {
  await seed(page, [record("a", billing)], "#project=a");
  await page.route(/project-files/, (r) => r.abort());
  await (await openProjects(page)).getByRole("menuitem", { name: /^Export all/ }).click();
  await expect(message(page)).toContainText("Nothing was exported.");
  await expect((await openProjects(page)).getByRole("menuitem", { name: /^Export all/ })).toContainText("Not exported yet");
});

test("FR-043: the code for files is not loaded with the page", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await seed(page, [record("a", billing)], "#project=a");
  await expect(undoButton(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked.filter((u) => /project-files/.test(u))).toEqual([]);
  await download(page, "Download project file");
  expect(asked.filter((u) => /project-files/.test(u))).toHaveLength(1);
});

test("the menu opens the file picker, by keyboard too, and a message's button holds what was typed after it", async ({ page, browserName }) => {
  await seed(page, [record("a", `${billing}// ${"x".repeat(6000)}\n`)], "#project=a");
  const item = (await openProjects(page)).getByRole("menuitem", { name: "Open files" });
  await item.focus();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Enter")]);
  expect(chooser.isMultiple()).toBe(true);

  if (browserName === "chromium") await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await (await openProjects(page)).getByRole("menuitem", { name: "Copy link" }).click();
  await expect(message(page)).toContainText("Link copied.");
  await modelText(page).fill("system Later {}\n");
  const [file] = await Promise.all([page.waitForEvent("download"), message(page).getByRole("button", { name: "Project file" }).click()]);
  expect(JSON.parse(fs.readFileSync(await file.path(), "utf8")).text).toBe("system Later {}\n");
});

for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
  test(`the menu and the report fit at ${width} by ${height} px, on both sides`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seed(page, [record("a", billing, withArch), ...Array.from({ length: 12 }, (_, i) => record(`p${i}`, billing))]);
    for (const side of ["model", "architecture"]) {
      await page.goto("about:blank");
      await page.goto(`./#project=a&side=${side}`);
      const list = await openProjects(page);
      const at = (await list.boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(width);
      expect(at.y + at.height).toBeLessThanOrEqual(height + 0.5); // WebKit rounds a box by parts of a pixel
      const last = list.getByTestId("project-row").last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await page.keyboard.press("Escape");
      await pick(page, Array.from({ length: 30 }, (_, i) => ({ name: `${"w".repeat(80)}${i}.txt`, text: "x" })));
      const box = (await report(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await expect(page.getByRole("button", { name: "OK" })).toBeInViewport();
      await page.getByRole("button", { name: "OK" }).click();
    }
  });
}
