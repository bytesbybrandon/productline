import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import rules from "../../../eventline/site/app/practice.js";
import { settled } from "../e2e/settled";
import { MODEL_KEY, billing, modelText, openProjects, savedState, undoButton, unzip } from "../e2e-productline/helpers";
import { enc, keptByToday, visit } from "./helpers";

// Spec 099, practice.md: the list, an attempt and its review, on records that today's app wrote.
const prompts = JSON.parse(fs.readFileSync(new URL("../../../eventline/site/app/prompts.json", import.meta.url), "utf8")) as { id: string; title: string; minutes: number; requirements: { id: string; text: string }[] }[];
const needs = prompts.find((p) => p.id === "billing")!.requirements;
type Practice = Omit<ReturnType<typeof rules.startAttempt>, "covered"> & { covered: readonly string[] };
type Saved = { id: string; name: string; text: string; practice?: Practice };

/** What today's app keeps of attempts at "Billing", each with its changes, and of an ordinary model before them. */
function kept(...attempts: Partial<Practice>[]) {
  return keptByToday((s) => {
    s.create({ text: "system Shop {}\n" });
    for (const change of attempts) {
      const { id } = (s.create({ name: "Billing practice", text: billing }) as { model: Saved }).model;
      s.update(id, { practice: { ...rules.startAttempt("billing", Date.parse("2026-12-28T12:00:00")), ...change } });
    }
  });
}
const paused = { status: "paused", lastTickAt: null, elapsedSeconds: 600 } as const;
const finished = { status: "finished", lastTickAt: null, elapsedSeconds: 2310, covered: [needs[0].id], notes: "Read model first." } as const;
const idsOf = (all: Record<string, string>) => Object.keys(all).filter((k) => k.startsWith(MODEL_KEY) && JSON.parse(all[k]).practice).map((k) => k.slice(MODEL_KEY.length));

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const bar = (page: Page) => page.getByTestId("practice-bar");
const time = (page: Page) => page.getByTestId("practice-time");
const toasts = (page: Page) => page.locator("[data-sonner-toast]");
const said = (page: Page) => bar(page).getByRole("status");
const all = (page: Page) => page.evaluate((key) => Object.keys(localStorage).filter((k) => k.startsWith(key)).map((k) => JSON.parse(localStorage.getItem(k)!)), MODEL_KEY) as Promise<Saved[]>;
const attempts = async (page: Page) => (await all(page)).filter((m) => m.practice);
const attempt = async (page: Page) => (await attempts(page))[0].practice!;
const full = (page: Page) => page.evaluate(() => void (Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }));
async function openList(page: Page) {
  await (await openProjects(page)).getByRole("menuitem", { name: "Practice", exact: true }).click();
  // While it closes, the menu lies over the list and takes a forced click.
  await expect(page.getByTestId("projects-list")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Practice", level: 1 })).toBeFocused();
}
const prompt = (page: Page, title: string) => page.locator(".pr-list details").filter({ has: page.getByRole("heading", { name: title, level: 2 }) });
async function start(page: Page, title = "Billing") {
  await openList(page);
  await prompt(page, title).locator("summary").click();
  await prompt(page, title).getByRole("button", { name: "Start" }).click();
}
/** Presses the button of the bar or the list, then the same one in the dialog that asks. */
async function sure(page: Page, name: string) {
  await button(page, name).click();
  await page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
}

for (const width of [1280, 390]) {
  test(`practise at ${width} px: start, type, pause, reload, go on, finish, tick and note; all of it is there again`, async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(r.url()));
    await page.setViewportSize({ width, height: 844 });
    await visit(page, {});
    await start(page);
    await expect(modelText(page)).toBeFocused();
    await expect(modelText(page)).toHaveValue("");
    await expect(time(page)).toHaveText("45 minutes left");
    // An empty attempt does not offer the example, which is its reference (PR-008).
    await expect(page.getByRole("button", { name: /example/i })).toHaveCount(0);
    await modelText(page).fill("system Mine {}\n");
    await button(page, "Pause").click();
    await expect(time(page)).toHaveText("Paused, 45 minutes left");
    await modelText(page).fill("system Mine {}\n\nactor A\n");
    await expect(savedState(page)).toHaveAttribute("data-state", "Saved");
    await page.reload();
    await expect(time(page)).toHaveText("Paused, 45 minutes left");
    await expect(modelText(page)).toHaveValue("system Mine {}\n\nactor A\n");
    await button(page, "Go on").click();
    await expect(button(page, "Pause")).toBeVisible();
    const references = () => asked.filter((u) => /assets\/(billing|rate-limiter|payment-webhook|twitter-pure)/.test(u));
    expect(references()).toEqual([]);
    await expect(button(page, "Reference")).toHaveCount(0);

    await sure(page, "Finish");
    // The button that was pressed is gone, so the focus goes to the bar's title.
    await expect(bar(page).getByRole("heading")).toBeFocused();
    // The page's own title comes first, and the model under it (#496).
    expect(await page.getByRole("heading").evaluateAll((all) => all.slice(0, 2).map((h) => `${h.tagName} ${h.textContent!.trim().split(":")[0]}`))).toEqual(["H1 Practice", "H2 Model"]);
    await expect(modelText(page)).toHaveJSProperty("readOnly", true);
    await page.getByRole("checkbox", { name: needs[0].text }).check();
    await page.getByRole("checkbox", { name: needs[2].text }).check();
    await page.getByLabel("Notes").fill("Next time: the read model first.");
    // Before the pause after typing ends: leaving saves it.
    await page.reload();
    await expect(page.getByText(`Requirements you covered: 2 of ${needs.length}`)).toBeVisible();
    await expect(page.getByLabel("Notes")).toHaveValue("Next time: the read model first.");
    await expect(time(page)).toHaveText(/^Finished: .*, 0 of 45 minutes used$/);

    await button(page, "Reference").click();
    await expect(button(page, "Reference")).toHaveAttribute("aria-pressed", "true");
    await expect(button(page, "Reference")).toBeFocused();
    await expect(modelText(page)).toHaveValue(/system BillingPlatform/);
    expect(references()).toHaveLength(1);
    await button(page, "Your model").click();
    await expect(modelText(page)).toHaveValue("system Mine {}\n\nactor A\n");
    expect((await attempts(page))[0].text).toBe("system Mine {}\n\nactor A\n");
    await button(page, "Continue in a copy").click();
    await expect(bar(page)).toHaveCount(0);
    await expect(modelText(page)).toHaveJSProperty("readOnly", false);
    expect(await all(page)).toHaveLength(2);
  });
}

test("one attempt at a time: the list names the unfinished one, goes on with it or gives it up", async ({ page }) => {
  await visit(page, kept(paused));
  await openList(page);
  await expect(page).toHaveTitle("Practice - eventline");
  await expect(page.getByTestId("unfinished")).toContainText("Billing practice is not finished: 35 minutes left.");
  await prompt(page, "Rate limiter").locator("summary").click();
  const off = prompt(page, "Rate limiter").getByRole("button", { name: "Start" });
  await expect(off).toHaveAttribute("aria-disabled", "true");
  await expect(off).toHaveAccessibleDescription("Finish or give up Billing practice first.");
  await off.click({ force: true });
  expect(await attempts(page)).toHaveLength(1);
  await button(page, "Go on").click();
  await expect(time(page)).toHaveText("35 minutes left");
  await expect(button(page, "Pause")).toBeVisible();

  await openList(page);
  expect((await attempt(page)).status, "the list pauses it").toBe("paused");
  await sure(page, "Give up");
  await expect(page.getByRole("heading", { name: "Practice", level: 1 })).toBeFocused();
  await expect(page.getByTestId("unfinished")).toHaveCount(0);
  expect(await attempts(page)).toEqual([]);
  expect((await all(page)).map((m) => m.name).sort()).toEqual(["Billing practice", "Shop"]);
  await button(page, /^Back to /).click();
  await expect(modelText(page)).toHaveValue(billing);
  await expect(bar(page)).toHaveCount(0);
});

test("leaving a running attempt for another model, a new one, a file or a link saves its text and pauses it", async ({ page }) => {
  const saved = kept(paused);
  const id = idsOf(saved)[0];
  const ways: [string, () => Promise<unknown>][] = [
    ["another model", async () => (await openProjects(page)).getByRole("menuitem", { name: /^Open Shop/ }).click()],
    ["a new model", async () => (await openProjects(page)).getByRole("menuitem", { name: "New model" }).click()],
    ["a file", () => page.getByTestId("open-files").setInputFiles({ name: "a.dsl", mimeType: "text/plain", buffer: Buffer.from("system File {}\n") })],
    ["a link", () => page.evaluate((h) => void (location.hash = h), `#play=${enc("system Link {}\n")}`)],
  ];
  for (const [what, leave] of ways) {
    await visit(page, saved, `#m=${id}`);
    await button(page, "Go on").click();
    await expect(button(page, "Pause")).toBeVisible();
    await modelText(page).fill(`${billing}\n// typed\n`);
    await leave();
    await expect(bar(page), what).toHaveCount(0);
    const [left] = await attempts(page);
    expect([left.practice!.status, left.text], what).toEqual(["paused", `${billing}\n// typed\n`]);
  }
  // After a link the page leads to the attempt.
  await page.getByText("Your practice attempt Billing practice is not finished.").locator("..").getByRole("button", { name: "Open it" }).click();
  await expect(time(page)).toHaveText("Paused, 35 minutes left");
});

test("five minutes left, no time left and the time over are said once each, and nothing stops the attempt", async ({ page }) => {
  await page.clock.install();
  const saved = kept({ ...paused, elapsedSeconds: 40 * 60 - 20 });
  await visit(page, saved, `#m=${idsOf(saved)[0]}`);
  await page.clock.runFor(2000);
  await button(page, "Go on").click();
  await expect(said(page)).toHaveText("The clock runs.");
  await page.clock.runFor(10_000);
  await expect(said(page)).toHaveText("The clock runs.");
  await page.clock.runFor(15_000);
  await expect(said(page)).toHaveText("5 minutes left.");
  await expect(time(page)).toHaveText("5 minutes left");
  await page.clock.runFor(250_000);
  await expect(time(page)).toHaveText("Less than a minute left");
  await page.clock.runFor(55_000);
  await expect(said(page)).toHaveText("Time is up. The clock now counts the time over.");
  await expect(time(page)).toHaveText("Time is up");
  await page.clock.runFor(125_000);
  await expect(time(page)).toHaveText("2 minutes over");
  await expect(said(page)).toHaveText("Time is up. The clock now counts the time over.");
  await expect(modelText(page)).toHaveJSProperty("readOnly", false);
  await button(page, "Pause").click();
  await expect(said(page)).toHaveText("The clock is paused.");
  const { elapsedSeconds } = await attempt(page);
  await page.clock.runFor(30_000);
  expect((await attempt(page)).elapsedSeconds).toBe(elapsedSeconds);
  expect(Math.abs(elapsedSeconds - (40 * 60 - 20 + 455))).toBeLessThan(3);
});

test("full storage: an attempt does not start; during one it is said once, and the clock goes on", async ({ page }) => {
  await page.clock.install();
  await visit(page, kept());
  await page.clock.runFor(1000);
  await openList(page);
  await prompt(page, "Billing").locator("summary").click();
  await full(page);
  await prompt(page, "Billing").getByRole("button", { name: "Start" }).click();
  await expect(toasts(page)).toHaveText(/The attempt did not start: browser storage is full or blocked\./);
  await expect(bar(page)).toHaveCount(0);

  const saved = kept({ ...paused, elapsedSeconds: 600 });
  await visit(page, saved, `#m=${idsOf(saved)[0]}`);
  await page.clock.runFor(1000);
  await button(page, "Go on").click();
  await page.evaluate(() => {
    const own = Storage.prototype.setItem;
    Object.assign(window, { room: () => void (Storage.prototype.setItem = own) });
  });
  await full(page);
  await page.clock.runFor(6000);
  await expect(toasts(page).filter({ hasText: "The time of this attempt is not saved" })).toHaveCount(1);
  await page.clock.runFor(60_000);
  await expect(toasts(page).filter({ hasText: "The time of this attempt is not saved" })).toHaveCount(0);
  await expect(time(page)).toHaveText("34 minutes left");
  expect((await attempt(page)).elapsedSeconds).toBe(600);
  // With room again the time that passed is saved too.
  await page.evaluate(() => (window as unknown as { room: () => void }).room());
  await page.clock.runFor(6000);
  expect((await attempt(page)).elapsedSeconds).toBeGreaterThan(665);
});

test("two tabs: what one does the other follows and says, and a tab's own change is not called another's", async ({ page, context }) => {
  const saved = kept(paused);
  const address = `#m=${idsOf(saved)[0]}`;
  await visit(page, saved, address);
  await button(page, "Go on").click();
  await expect(button(page, "Pause")).toBeVisible();
  // The page's own reload pauses the attempt, and that is not another tab.
  await page.reload();
  await expect(time(page)).toHaveText("Paused, 35 minutes left");
  await expect(toasts(page)).toHaveCount(0);

  const other = await context.newPage();
  await other.goto(`./${address}`);
  await button(other, "Go on").click();
  await expect(toasts(page).filter({ hasText: "Another tab went on with this attempt." })).toBeVisible();
  await button(other, "Pause").click();
  await expect(toasts(page).filter({ hasText: "Another tab paused this attempt." })).toBeVisible();
  await expect(time(page)).toHaveText(/^Paused/);
  await sure(other, "Finish");
  await expect(toasts(page).filter({ hasText: "Another tab finished this attempt." })).toBeVisible();
  await expect(modelText(page)).toHaveJSProperty("readOnly", true);
  // Ticks from both are kept.
  await page.getByRole("checkbox", { name: needs[0].text }).check();
  await other.getByRole("checkbox", { name: needs[1].text }).check();
  await expect.poll(async () => (await attempt(page)).covered).toEqual([needs[0].id, needs[1].id]);
  await expect(toasts(other)).toHaveCount(0);
});

test("two tabs: an attempt given up or deleted in one is an ordinary model, or gone, in the other", async ({ page, context }) => {
  const saved = kept(paused);
  const address = `#m=${idsOf(saved)[0]}`;
  await visit(page, saved, address);
  await expect(bar(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto(`./${address}`);
  await sure(other, "Give up");
  await expect(bar(other)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(toasts(page).filter({ hasText: "Another tab gave this attempt up." })).toBeVisible();
  await expect(toasts(other)).toHaveCount(0);

  await visit(page, saved, address);
  await expect(bar(page)).toBeVisible();
  await other.evaluate((k) => localStorage.removeItem(k), MODEL_KEY + address.slice(3));
  await expect(page.getByTestId("notice-deleted")).toBeVisible();
  await expect(button(page, "Finish")).toHaveCount(0);
});

test("today's attempts: a running one opens by itself and paused, a finished one shows its review, one without its prompt says so", async ({ page }) => {
  await visit(page, kept({ elapsedSeconds: 600 }));
  await expect(time(page)).toHaveText("Paused, 35 minutes left");
  await expect(modelText(page)).toHaveValue(billing);
  expect(await attempt(page)).toEqual({ ...rules.startAttempt("billing", Date.parse("2026-12-28T12:00:00")), ...paused });

  await visit(page, kept(finished));
  await openList(page);
  await prompt(page, "Billing").locator("summary").click();
  await prompt(page, "Billing").getByRole("button", { name: /28.*38 of 45 minutes, 1 of 8 requirements ticked/ }).click();
  await expect(time(page)).toHaveText(/^Finished: .*28.*, 38 of 45 minutes used$/);
  await expect(page.getByRole("checkbox", { name: needs[0].text })).toBeChecked();
  await expect(page.getByLabel("Notes")).toHaveValue("Read model first.");
  await expect(undoButton(page)).toBeDisabled();

  const saved = kept({ ...finished, promptId: "gone" });
  await visit(page, saved, `#m=${idsOf(saved)[0]}`);
  await expect(page.getByText("The prompt for this attempt is no longer available.")).toBeVisible();
  await expect(page.getByLabel("Notes")).toHaveValue("Read model first.");
  await expect(button(page, "Reference")).toHaveCount(0);
});

test("a paused attempt does not open by itself, and one that was deleted does not stand in the way", async ({ page }) => {
  await visit(page, kept(paused));
  await expect(modelText(page)).toBeVisible();
  const id = (await attempts(page))[0].id;
  await page.goto("./favicon-none");
  await page.goto(`./#m=${id}`);
  await expect(bar(page)).toBeVisible();
  await page.evaluate((k) => localStorage.removeItem(k), MODEL_KEY + id);
  await page.goto("./favicon-none");
  await page.goto("./");
  await expect(modelText(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test("a finished attempt is renamed and deleted in the menu, and Export all has its review in words", async ({ page }) => {
  await visit(page, kept(finished));
  const list = await openProjects(page);
  const [file] = await Promise.all([page.waitForEvent("download"), list.getByRole("menuitem", { name: /^Export all/ }).click()]);
  const text = unzip(fs.readFileSync(await file.path())).find((f) => f.name === "text/Billing practice.txt")!.text;
  expect(text).toContain("Time used: 38 of 45 minutes");
  expect(text).toContain(`- ${needs[0].text}\n\nNotes:\nRead model first.`);

  await (await openProjects(page)).getByRole("menuitem", { name: "Rename Billing practice" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("First try");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await attempts(page))[0].name).toBe("First try");
  expect(await attempt(page)).toMatchObject(finished);
  await (await openProjects(page)).getByRole("menuitem", { name: "Delete First try" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => attempts(page)).toEqual([]);
});

test("without the reference or practice's code the page says so, and a second press loads it", async ({ page }) => {
  const saved = kept(finished);
  await page.route(/assets\/(billing|practice-parts)-.*\.js/, (route) => route.abort());
  await visit(page, saved, `#m=${idsOf(saved)[0]}`);
  await expect(page.getByText("Practice did not load.")).toBeVisible();
  await expect(modelText(page)).toHaveValue(billing);
  await page.unroute(/assets\/(billing|practice-parts)-.*\.js/);
  await page.route(/assets\/billing-.*\.js/, (route) => route.abort());
  await button(page, "Try again").click();
  await button(page, "Reference").click();
  await expect(page.getByText("The reference did not load.")).toBeVisible();
  await expect(modelText(page)).toHaveValue(billing);
  await page.unroute(/assets\/billing-.*\.js/);
  await button(page, "Reference").click();
  await expect(button(page, "Reference")).toHaveAttribute("aria-pressed", "true");
});

for (const mode of ["dark", "light"]) {
  test(`in ${mode} axe finds nothing in the list, an attempt and the review, and nothing runs off the side`, async ({ page }) => {
    test.setTimeout(120_000);
    const long = keptByToday((s) => void s.create({ name: "Subscription billing with refunds, reminders and a schedule for every region", text: billing }));
    const [run, done] = [kept(paused), kept(finished)];
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const clean = async (where: string) => {
        await settled(page);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.flatMap((v) => v.nodes.map((n) => `${where} at ${width}: ${v.id} at ${n.target.join(" ")}: ${n.any[0]?.message ?? v.help}`))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where} at ${width}`).toBeLessThanOrEqual(0);
      };
      await visit(page, { ...long, ...run, "eventline.app.v1.index": "[]", "eventline.app.mode": mode }, `#m=${Object.keys(long).find((k) => k.startsWith(MODEL_KEY))!.slice(MODEL_KEY.length)}`);
      await openList(page);
      await prompt(page, "Billing").locator("summary").click();
      await clean("the list");
      await button(page, "Go on").click();
      await expect(button(page, "Pause")).toBeVisible();
      await clean("an attempt");
      await visit(page, { ...done, "eventline.app.mode": mode }, `#m=${idsOf(done)[0]}`);
      await expect(page.getByLabel("Notes")).toBeVisible();
      await clean("the review");
      if (width === 1280) {
        const [notes, box] = await Promise.all([page.getByLabel("Notes").boundingBox(), page.locator(".pr-review").boundingBox()]);
        expect(notes!.y + notes!.height, "the notes are in sight whole").toBeLessThanOrEqual(box!.y + box!.height);
      }
      await button(page, "Reference").click();
      await expect(button(page, "Reference")).toHaveAttribute("aria-pressed", "true");
      await clean("the reference");
    }
  });
}

test("an attempt is checked for language only, then by Event Modeling; a set chosen during it holds", async ({ page }) => {
  const set = (name: string) => page.getByRole("group", { name: "Which checks to run", includeHidden: true }).getByRole("button", { name, exact: true, includeHidden: true });
  const expectSet = (name: string) => expect(set(name)).toHaveAttribute("aria-pressed", "true");
  const unfold = () => page.getByTestId("findings").locator("summary").click();
  await visit(page, kept(paused));
  const id = (await attempts(page))[0].id;
  const reopen = async () => {
    await page.goto("./favicon-none");
    await page.goto(`./#m=${id}`);
    await expect(bar(page)).toBeVisible();
  };
  await expectSet("Event Modeling"); // the ordinary model beside it
  await reopen();
  await expectSet("Language");
  await expect(page).not.toHaveURL(/&p=/);
  await button(page, "Go on").click();
  await expectSet("Language");
  await sure(page, "Finish");
  await expectSet("Event Modeling");
  await page.reload();
  await expectSet("Event Modeling");

  for (const name of ["Event Modeling", "Opinionated"]) {
    const saved = kept(paused);
    await visit(page, saved, `#m=${idsOf(saved)[0]}`);
    await expectSet("Language");
    await unfold();
    await set(name).click();
    await page.reload();
    await expectSet(name);
    await sure(page, "Finish");
    await expectSet(name);
  }

  const saved = kept(paused);
  await visit(page, saved, `#m=${idsOf(saved)[0]}`);
  await expectSet("Language");
  await sure(page, "Give up");
  await expect(bar(page)).toHaveCount(0);
  await expectSet("Event Modeling");
});

for (const [state, change, there] of [["running", {}, 0], ["paused", paused, 0], ["finished", finished, 1]] as const) {
  test(`spec 100 FR-002: "Use your AI" is ${there ? "there again" : "not there"} in an attempt that is ${state}`, async ({ page }) => {
    const all = kept(change);
    const entry = page.getByRole("menuitem", { name: "Use your AI" });
    await visit(page, all, `#project=${idsOf(all)[0]}`);
    await expect(bar(page)).toBeVisible();
    await expect(button(page, "Use your AI")).toHaveCount(there);
    if (there) {
      // Its text cannot be edited, so no answer can be taken.
      await button(page, "Use your AI").click();
      await expect(page.getByTestId("copy-dialog")).toContainText("In the copy:");
      await expect(button(page, "Paste the answer")).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await openProjects(page);
    await expect(entry).toHaveCount(there);
  });
}

test("spec 100: an ordinary model of eventline's app is copied with its hints and the guide to the language, and nothing else is asked for", async ({ page, baseURL }) => {
  // Only Chromium lets a test use the real clipboard.
  await page.addInitScript(() => { navigator.clipboard.writeText = async () => {}; });
  const asked: string[] = [];
  await visit(page, keptByToday((s) => void s.create({ name: "Billing", text: billing })));
  await (await openProjects(page)).getByRole("menuitem", { name: /^Open Billing/ }).click();
  await page.waitForLoadState("networkidle");
  page.on("request", (r) => asked.push(r.url()));
  await button(page, "Use your AI").click();
  const dialog = page.getByTestId("copy-dialog");
  await expect(dialog).toContainText("your model, what the checks found (3 hints) and a short guide to the language");
  await dialog.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(dialog).toContainText("Copied. Paste it into the AI you use, and come back here with its answer.");
  await dialog.getByRole("textbox", { name: "The answer" }).fill(`\`\`\`\n${billing.replace("openInvoice", "startInvoice")}\`\`\``);
  await dialog.getByRole("button", { name: "Read the answer" }).click();
  await expect(dialog).toContainText("the command openInvoice");
  await dialog.getByRole("button", { name: "Take it" }).click();
  await expect(toasts(page).first()).toContainText("The answer is in your model.");
  await expect(modelText(page)).toHaveValue(/startInvoice/);
  expect(asked.some((u) => u.includes("CopyDialog"))).toBe(true);
  expect(asked.filter((u) => !u.startsWith(new URL("assets/", baseURL).href))).toEqual([]);
});
