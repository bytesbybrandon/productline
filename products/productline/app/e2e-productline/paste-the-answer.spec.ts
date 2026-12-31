import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { settled } from "../e2e/settled";
import { billing, modelText, openProjects, record, seed, stored, undoButton } from "./helpers";

// Spec 100, "The answer" (#654): what an AI wrote, back into the model.
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
const mine = `${billing.trimEnd()}\n\ncontext Notices {\n  Admin -> sendNotice(noticeId)\n    --[default]--> [notice-sent { noticeId }]\n  Admin -> dropNotice(noticeId)\n    --[default]--> [notice-dropped { noticeId }]\n}\n`;
const NOTICES = "context Notices {\n  Admin -> sendNotice(noticeId)\n    --[default]--> [notice-sent { noticeId, at: clock.wall() }]\n}";
const reply = (text: string) => `Of course. Here it is:\n\n\`\`\`eventline\n${text.trimEnd()}\n\`\`\`\n\nTell me if you want more.`;
const dialog = (page: Page) => page.getByTestId("copy-dialog");
const press = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true }).click();
const box = (page: Page) => dialog(page).getByRole("textbox", { name: "The answer" });
const title = (page: Page) => dialog(page).getByRole("heading", { level: 2 });
const copied = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

async function open(page: Page, text = mine) {
  await seed(page, [record("a", text)], "#project=a");
  await page.getByRole("button", { name: "Use your AI" }).click();
  await press(page, "Paste the answer");
  await expect(box(page)).toBeFocused();
}
async function answer(page: Page, text: string) {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await press(page, "Paste");
}

test("a whole model with a renamed command: what it removes is named first, and taking it is one step of Undo", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await seed(page, [record("a", mine)], "#project=a");
  await page.getByRole("button", { name: "Use your AI" }).click();
  await expect(dialog(page)).toContainText("In the copy:");
  expect(asked.filter((u) => u.includes("AnswerPart"))).toEqual([]);
  await press(page, "Paste the answer");
  await expect(box(page)).toBeFocused();
  expect(asked.some((u) => u.includes("AnswerPart"))).toBe(true);
  const renamed = mine.replaceAll("sendNotice", "postNotice");
  await answer(page, reply(renamed));
  await expect(title(page)).toHaveText("The changed model");
  await expect(title(page)).toBeFocused();
  await expect(dialog(page)).toContainText("Nothing has changed yet. 1 line is added and 1 removed.");
  await expect(dialog(page)).toContainText("This would remove 1 thing:");
  await expect(dialog(page).getByRole("listitem").first()).toHaveText("the command sendNotice, from the context Notices");
  await expect(dialog(page).locator("mark")).toHaveText(["sendNotice", "postNotice"]);
  const same = dialog(page).getByRole("button", { name: /lines the same: show$/ });
  const before = await same.count();
  await same.first().click();
  await expect(same).toHaveCount(before - 1);
  await expect(modelText(page)).toHaveValue(mine);
  await press(page, "Take it");
  await expect(modelText(page)).toHaveValue(renamed);
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("The answer is in your model.");
  await expect(page.getByRole("button", { name: "Use your AI" })).toBeFocused();
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(mine);
  await expect(undoButton(page)).toBeDisabled();
});

test("a piece never replaces the model: a context goes over its own, a new command into the context of its boundary, and the rest to the end", async ({ page }) => {
  await open(page);
  await answer(page, reply(NOTICES));
  await expect(title(page)).toHaveText("Only the context Notices");
  await expect(dialog(page)).toContainText("What the checks would then say about the whole model");
  await expect(dialog(page)).not.toContainText("the old one stays too");
  await expect(dialog(page).getByRole("listitem").first()).toHaveText("the command dropNotice, from the context Notices");
  await press(page, "Take it into Notices");
  await expect(modelText(page)).toHaveValue(mine.slice(0, mine.indexOf("context Notices")) + NOTICES + "\n");
  await undoButton(page).click();
  await expect(modelText(page)).toHaveValue(mine);

  await page.getByRole("button", { name: "Use your AI" }).click();
  await press(page, "Paste the answer");
  const boundary = /boundary (\w+)\((\w+)\)/.exec(mine)!;
  await answer(page, `You could add this:\n\nAdmin -> holdIt(${boundary[2]}) in ${boundary[1]}(${boundary[2]})\n  --[default]--> [it-held { ${boundary[2]} }]\nreadmodel Held(day) = [it-held*(day)] => { day }\n\nShall I go on?`);
  await expect(title(page)).toHaveText("Only a piece of the model");
  await expect(dialog(page)).toContainText("New: holdIt. It goes into the context");
  await expect(dialog(page)).toContainText("New: Held. It goes to the end, because the app cannot tell where it belongs.");
  await expect(dialog(page)).toContainText("the old one stays too");
  await expect(dialog(page)).not.toContainText("This would remove");
  await expect(dialog(page)).toContainText("lines are added and none removed; no command, read model or context is lost.");
  await press(page, "Take it");
  await expect(modelText(page)).toHaveValue(/holdIt[\s\S]*dropNotice[\s\S]*readmodel Held\(day\).*\n$/);
});

test("an answer that does not read cannot be taken: its line is shown, corrected here or copied for the AI", async ({ page }) => {
  await open(page);
  const bad = reply(mine.replace("Admin -> sendNotice(noticeId)", "Admin -> sendNotice(noticeId"));
  await answer(page, bad);
  await expect(title(page)).toHaveText("The answer cannot be read");
  await expect(dialog(page).getByRole("button", { name: /^Take it/ })).toHaveCount(0);
  await expect(dialog(page)).toContainText(/Line \d+ of the model in the answer: /);
  await expect(dialog(page).locator(".bad")).toContainText("sendNotice(noticeId");
  await press(page, "Copy the problem");
  await expect(box(page)).toHaveValue(bad);
  expect(await copied(page)).toContain("Admin -> sendNotice(noticeId\n");
  await press(page, "Read the answer");
  await press(page, "Correct it here");
  await expect(box(page)).toBeFocused();
  expect(await box(page).evaluate((b: HTMLTextAreaElement) => b.value.slice(b.selectionStart, b.selectionEnd))).toBe("  Admin -> sendNotice(noticeId");
  await page.keyboard.type("  Admin -> sendNotice(noticeId) // mine");
  await press(page, "Read the answer");
  await expect(title(page)).toHaveText("The changed model");
  await press(page, "Leave it");
  await expect(dialog(page)).toHaveCount(0);
  await expect(modelText(page)).toHaveValue(mine);
});

test("a reply without any model says how it begins, and the request for one can be copied", async ({ page }) => {
  await open(page);
  await box(page).fill("What should happen to a notice that nobody reads?\nTell me first.");
  await press(page, "Read the answer");
  await expect(title(page)).toHaveText("No model in this answer");
  await expect(dialog(page).locator("blockquote")).toHaveText("What should happen to a notice that nobody reads?");
  await press(page, "Copy the request");
  expect(await copied(page)).toBe("Give me the whole model back in one code block, with nothing left out.");
  await expect(box(page)).toHaveValue(/^What should happen/);
});

test("an answer that has one thing twice is refused with its name, and the request for the whole model can be copied", async ({ page }) => {
  await open(page);
  await answer(page, `Before:\n${reply("readmodel V(a) = [e(a)] => { a }")}\nAfter:\n${reply("readmodel V(a) = [f(a)] => { a }")}`);
  await expect(title(page)).toHaveText("This piece cannot be put in");
  await expect(dialog(page)).toContainText("The answer has V twice.");
  await expect(dialog(page).getByRole("button", { name: /^Take it/ })).toHaveCount(0);
  await press(page, "Copy the request");
  expect(await copied(page)).toContain("Give me the whole model back");
});

test("a fault nobody expected is said, and the text stays", async ({ page }) => {
  await open(page);
  await box(page).fill(reply(NOTICES));
  await page.evaluate(() => {
    const split = String.prototype.split;
    String.prototype.split = function (this: string, ...by: [string]) {
      if (this.startsWith("Of course.")) throw new Error("unexpected");
      return split.apply(this, by as never);
    } as typeof split;
  });
  await press(page, "Read the answer");
  await expect(dialog(page).getByRole("status")).toContainText("The app could not read this answer. Your model stays as it is.");
  await expect(box(page)).toHaveValue(reply(NOTICES));
});

test("a long answer that is pasted with the keys is never laid out in the box, and rows out of sight are not laid out (#675)", async ({ page }) => {
  await open(page);
  const lines = Array.from({ length: 3000 }, (_, i) => `// Note ${i}`).join("\n");
  // The box as it would be drawn: the most text that it held.
  await box(page).evaluate((el: HTMLTextAreaElement) => {
    const seen = window as unknown as { held: number };
    seen.held = 0;
    new MutationObserver(() => { seen.held = Math.max(seen.held, el.value.length); }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  await page.evaluate((t) => navigator.clipboard.writeText(t), reply(`${mine}\n${lines}\n`));
  await page.keyboard.press("Control+v");
  await expect(title(page)).toHaveText("The changed model");
  expect(await page.evaluate(() => (window as unknown as { held: number }).held)).toBe(0);
  const last = dialog(page).getByRole("group", { name: "The difference" }).locator("li").last();
  const drawn = () => last.locator("code").evaluate((el) => el.checkVisibility({ contentVisibilityAuto: true }));
  expect(await drawn()).toBe(false);
  await last.scrollIntoViewIfNeeded();
  await expect.poll(drawn).toBe(true);
  await expect(last).toContainText("// Note 2999");
});

test("what is in the box already stays when more is pasted at the caret", async ({ page }) => {
  await open(page);
  await box(page).fill("Before after");
  await box(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(7, 7));
  await page.evaluate(() => navigator.clipboard.writeText("and "));
  await page.keyboard.press("Control+v");
  await expect(title(page)).toHaveText("No model in this answer");
  await press(page, "Paste another");
  await expect(box(page)).toHaveValue("Before and after");
});

test("where the page may not read the clipboard, the person pastes, and that is read at once", async ({ page }) => {
  await page.addInitScript(() => { navigator.clipboard.readText = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
  await open(page);
  await answer(page, reply(NOTICES));
  await expect(dialog(page)).toContainText("The browser did not let the page paste, so paste it into the box yourself.");
  await expect(box(page)).toBeFocused();
  await page.keyboard.press("Control+v");
  await expect(title(page)).toHaveText("Only the context Notices");
});

test("a model that has an error: a whole answer can be taken, and a piece cannot", async ({ page }) => {
  await open(page, mine.replace("Admin -> dropNotice(noticeId)", "Admin -> dropNotice(noticeId"));
  await answer(page, reply(NOTICES));
  await expect(title(page)).toHaveText("This piece cannot be put in");
  await press(page, "Paste another");
  await box(page).fill(reply(mine));
  await press(page, "Read the answer");
  await expect(dialog(page)).toContainText("Your own model has an error");
  await press(page, "Take it");
  await expect(modelText(page)).toHaveValue(mine);
});

test("a model that another tab changed meanwhile is compared again before it is taken", async ({ page, context }) => {
  await open(page);
  const changed = mine.replaceAll("dropNotice", "endNotice");
  await answer(page, reply(changed));
  const other = await context.newPage();
  await other.goto("./#project=a");
  const theirs = `${mine}// theirs\n`;
  await modelText(other).fill(theirs);
  await expect.poll(async () => (await stored(page, "a")).text).toBe(theirs);
  await other.close();
  await expect(modelText(page)).toHaveValue(theirs);
  await press(page, "Take it");
  await expect(dialog(page)).toContainText("Your model changed in the meantime, so this was made again.");
  await expect(dialog(page)).toContainText("1 comment line");
  await press(page, "Take it");
  await expect(modelText(page)).toHaveValue(changed);
});

test("a part that does not load is said, and the dialog stays", async ({ page }) => {
  await page.route(/AnswerPart/, (r) => r.abort());
  await seed(page, [record("a", mine)], "#project=a");
  await page.getByRole("button", { name: "Use your AI" }).click();
  await press(page, "Paste the answer");
  await expect(page.locator("[data-sonner-toast]").first()).toContainText("This part did not load.");
  await expect(dialog(page)).toContainText("In the copy:");
});

for (const [side, code] of [["architecture", /ArchitectureSide/], ["screens", /ScreensSide-.*js/]] as const) {
  test(`what is pasted stays when the code of ${side} arrives after the dialog was opened, and the focus goes back to the button`, async ({ page }) => {
    let arrive = () => {};
    const held = new Promise<void>((go) => { arrive = go; });
    await page.route(code, async (r) => { await held; await r.continue(); });
    await seed(page, [record("a", mine, { project: { v: 1, architecture: { on: true, rev: 1, text: "" }, screens: { on: true } } })], `#project=a&side=${side}`);
    await page.getByRole("button", { name: "Use your AI" }).click();
    await press(page, "Paste the answer");
    await box(page).fill(reply(NOTICES));
    const waiting = page.getByText(side === "screens" ? /^Loading the screens/ : /^Loading the architecture/).filter({ visible: true });
    await expect(waiting).toHaveCount(1);
    arrive();
    await expect(waiting).toHaveCount(0);
    await expect(box(page)).toHaveValue(reply(NOTICES));
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Use your AI" })).toBeFocused();
  });
}

for (const [width, mode] of [[320, "light"], [320, "dark"], [390, "light"], [1280, "light"], [1280, "dark"]] as const) {
  test(`at ${width} pixels, ${mode}: each step fits, its buttons are in sight, axe finds nothing, and the keyboard does it`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: width < 800 ? 640 : 800 });
    await seed(page, [record("a", mine)], "#project=a");
    if (width < 768) await (await openProjects(page)).getByRole("menuitem", { name: "Use your AI" }).press("Enter");
    else await page.getByRole("button", { name: "Use your AI" }).press("Enter");
    const fits = async (last: string) => {
      await settled(page);
      const at = (await dialog(page).boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.x + at.width).toBeLessThanOrEqual(width);
      expect(await dialog(page).evaluate((d) => Math.max(...[d, ...d.querySelectorAll(".answer-body")].map((x) => x.scrollWidth - x.clientWidth)))).toBe(0);
      await expect(dialog(page).getByRole("button", { name: last, exact: true })).toBeInViewport({ ratio: 1 });
      expect((await new AxeBuilder({ page }).include('[data-testid="copy-dialog"]').analyze()).violations.map((v) => v.id)).toEqual([]);
    };
    await dialog(page).getByRole("button", { name: "Paste the answer" }).press("Enter");
    await expect(box(page)).toBeVisible();
    await fits("Paste");
    for (const [text, last] of [["No.", "Copy the request"], [reply(mine.replace("Admin -> dropNotice(noticeId)", "Admin -> dropNotice(noticeId")), "Copy the problem"]]) {
      await box(page).fill(text);
      await dialog(page).getByRole("button", { name: "Read the answer" }).press("Enter");
      await fits(last);
      await dialog(page).getByRole("button", { name: /^(Paste another|Correct it here)$/ }).press("Enter");
    }
    await box(page).fill(reply(NOTICES));
    await dialog(page).getByRole("button", { name: "Read the answer" }).press("Enter");
    await fits("Take it into Notices");
    await dialog(page).getByRole("button", { name: "Take it into Notices" }).press("Enter");
    await expect.poll(async () => (await stored(page, "a")).text).toContain("at: clock.wall()");
  });
}
