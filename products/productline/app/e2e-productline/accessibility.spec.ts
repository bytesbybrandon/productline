import { DEFAULT_ARCH } from "archline-axi";
import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { settled } from "../e2e/settled";
import fs from "node:fs";
import { details, billing, board, box, modelText, record, seed, withArchitecture, options, pressOption } from "./helpers";

// WCAG 2.2 A and AA as far as axe checks it, on the Model alone and on the workspace (spec 071 SC-005), with the
// rule archline's suite leaves out for diagram nodes, whose separate SVG texts axe joins without a space.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NAME_RULE = "label-content-name-mismatch";

async function violations(page: Page, where: string) {
  await settled(page);
  const all = await new AxeBuilder({ page }).withTags(TAGS).disableRules([NAME_RULE]).analyze();
  const names = await new AxeBuilder({ page }).withRules([NAME_RULE]).exclude(".al-node").analyze();
  return [...all.violations, ...names.violations].flatMap((v) => v.nodes.map((n) => `${where}: ${v.id} at ${n.target.join(" ")}: ${n.any[0]?.message ?? v.help}`));
}

type Color = number[];
const contrast = (a: Color, b: Color) => {
  const light = (c: Color) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};
/** A button's fill and line, what stands around it, and how well its words and its edge can be seen. */
async function look(button: Locator) {
  const { back, fill, line, words, shadow } = await button.evaluate((el) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const over = (colors: string[]) => {
      for (const c of ["#fff", ...colors]) { canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); }
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const around: string[] = [];
    for (let e = el.parentElement; e; e = e.parentElement) around.unshift(getComputedStyle(e).backgroundColor);
    const css = getComputedStyle(el);
    const own = [...around, css.backgroundColor];
    return { back: over(around), fill: over(own), line: over([...own, css.borderTopColor]), words: over([...own, css.color]), shadow: css.boxShadow };
  });
  return { fill, line, shadow, words: contrast(words, fill), edge: Math.max(contrast(line, back), contrast(fill, back)) };
}

test("the saved state is heard once, at each width", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("./");
    await expect(board(page)).toBeVisible();
    expect((await page.getByRole("banner").ariaSnapshot()).match(/Draft/g)).toHaveLength(1);
  }
});

// Everything productline shows, in each of its modes (spec 078 FR-065, FR-066).
for (const mode of ["dark", "light"]) {
  test.describe(`${mode} mode`, () => {
    test.beforeEach(({ page }) => page.addInitScript((m) => localStorage.setItem("productline.v1.ui.mode", m), mode));

    test("the Model alone has no axe violation", async ({ page }) => {
      await page.goto("./");
      await expect(board(page)).toBeVisible();
      expect(await violations(page, "Model alone")).toEqual([]);
      await page.getByRole("button", { name: "Hide text" }).click();
      expect(await violations(page, "Text hidden")).toEqual([]);
      await page.getByRole("button", { name: "Show text" }).click();
      // With a box selected, so its lines are marked and the rest is dimmed, on the light board too, and while the text is behind.
      await box(page, "cmd:addItem").click();
      await expect(page.getByTestId("lit-line").first()).toBeVisible();
      await page.waitForTimeout(300);
      expect(await violations(page, "selected")).toEqual([]);
      await options(page);
      expect((await violations(page, "the options")).filter((v) => !v.includes(": aria-hidden-focus at "))).toEqual([]);
      await pressOption(page, "Light drawing");
      await modelText(page).fill("User -> \n");
      await expect(page.getByTestId("board-status")).not.toBeEmpty();
      expect(await violations(page, "light and behind")).toEqual([]);
    });

    test("an empty project's start has no axe violation", async ({ page }) => {
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 640 });
        await seed(page, [record("a", "")], "#project=a");
        await expect(page.getByRole("button", { name: "Use these lines" })).toBeVisible();
        expect(await violations(page, `start at ${width}`)).toEqual([]);
      }
    });

    test("the overview, one context, a name's facts and the links have no axe violation", async ({ page }) => {
      await seed(page, [record("a", fs.readFileSync(new URL("./fixtures/model-large.dsl", import.meta.url), "utf8")), record("b", billing)], "#project=a");
      await expect(page.getByTestId("overview")).toBeVisible();
      expect(await violations(page, "overview")).toEqual([]);
      await page.getByRole("combobox", { name: "Find a name" }).fill("ship");
      expect(await violations(page, "names")).toEqual([]);
      await page.keyboard.press("Enter");
      await details(page).click();
      await expect(box(page, "cmd:addShipment").or(board(page)).first()).toBeVisible();
      await page.waitForTimeout(300);
      expect(await violations(page, "one context")).toEqual([]);
      await seed(page, [record("b", billing)], "#project=b");
      await pressOption(page, "Links");
      await expect(page.getByRole("link", { name: /^Open system context/ }).first()).toBeVisible();
      await page.waitForTimeout(300); // the button changes colour
      expect(await violations(page, "links")).toEqual([]);
    });

    test("the findings have no axe violation", async ({ page }) => {
      const faulty = billing.replace("in Invoice(invoiceId)", "in Nowhere(invoiceId)");
      await seed(page, [record("a", faulty)], "#project=a");
      await page.getByTestId("findings").locator("summary").click();
      await page.getByRole("button", { name: "Stricter" }).click();
      await expect(page.locator(".found-badge").first()).toBeAttached();
      await page.waitForTimeout(300); // the button changes colour
      expect(await violations(page, "findings")).toEqual([]);
    });

    test("the workspace with the Model tab has no axe violation", async ({ page }) => {
      await withArchitecture(page);
      await page.waitForTimeout(800);
      expect(await violations(page, "workspace")).toEqual([]);
    });

    // productline draws archline's workspace in its own colours, so archline's suite does not speak for them (spec 078 D7).
    for (const width of [1440, 390]) {
      test(`every panel, menu and dialog of Architecture has no axe violation at ${width} px`, async ({ page }) => {
        test.slow();
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.setViewportSize({ width, height: 844 });
        await withArchitecture(page, billing);
        const found = await violations(page, "drawing");
        const drawer = async (name: string) => {
          const show = page.getByRole("button", { name, exact: true }); // absent while the panel is open
          if (await show.isVisible()) await show.click();
        };
        const look = async (where: string) => {
          found.push(...(await violations(page, where)).filter((v) => !v.includes(": aria-hidden-focus at "))); // as archline's suite: an open menu holds the focus
        };
        const close = () => page.keyboard.press("Escape");
        await drawer("Show design panel");
        for (const tab of ["Model", "Arch", "Load", "Services", "Data"]) {
          await page.getByRole("tab", { name: tab, exact: true }).click();
          await look(tab);
          if (tab !== "Load") continue;
          const target = page.getByTestId("system-goals").getByLabel("Availability target");
          await target.fill("99.99");
          await target.press("Enter");
          await expect(page.locator(".al-node.is-added").first()).toBeAttached();
          await look("new part");
        }
        await page.getByRole("tab", { name: "Arch", exact: true }).click();
        const arch = page.getByTestId("arch-text");
        const good = await arch.inputValue();
        await arch.fill(`${good}zon`);
        await expect(page.getByTestId("arch-refused")).toBeVisible();
        await look("Arch with an error");
        await arch.fill(good);
        await expect(page.getByTestId("arch-refused")).toHaveCount(0);
        await page.getByTestId("arch-reference-open").click();
        await expect(page.getByTestId("arch-reference")).toBeVisible();
        await look("Statements");
        await close();
        if (width === 390) await page.getByRole("button", { name: "Hide design panel" }).or(page.getByRole("button", { name: "Close Model and design" })).last().click();
        await drawer("Show trace panel");
        for (const tab of ["Timeline", "Metrics", "Trace"]) {
          await page.getByRole("tab", { name: tab, exact: true }).click();
          await look(tab);
        }
        await page.getByTestId("node-list").getByRole("button").first().click();
        await expect(page.getByTestId("node-details")).toBeVisible();
        await look("selected node");
        await expect(page.getByTestId("node-list").getByRole("button", { pressed: true }).locator("svg").first()).toHaveCSS("color", "rgb(255, 255, 255)");
        await page.getByTestId("node-details").getByRole("button").nth(1).click(); // the press on the part chose the first (spec 091 FR-014)
        await expect(page.locator(".al-node.is-traced").first()).toBeAttached();
        await look("traced part");
        if (width === 390) await page.getByRole("button", { name: "Hide trace panel" }).or(page.getByRole("button", { name: "Close Trace, timeline and metrics" })).last().click();
        await look("the drawing with a traced part");
        // The chosen name in both texts (spec 091 FR-015).
        await drawer("Show design panel");
        await expect(page.getByTestId("arch-text")).toBeVisible();
        await arch.fill(`${good}\ncache InvoiceStatus redis`);
        await arch.evaluate((el: HTMLTextAreaElement) => { el.setSelectionRange(el.value.length - 8, el.value.length - 8); el.click(); });
        await expect(page.getByTestId("arch-lit")).toHaveCount(1);
        await look("Arch with a chosen name");
        await page.getByRole("tab", { name: "Model", exact: true }).click();
        await expect(page.getByTestId("lit-line").first()).toBeAttached();
        await look("Model with a chosen name");
        if (width === 390) await page.getByRole("button", { name: "Hide design panel" }).or(page.getByRole("button", { name: "Close Model and design" })).last().click();
        await page.getByRole("button", { name: "Document menu" }).click();
        await expect(page.getByRole("menu")).toBeVisible();
        await look("document menu");
        await close();
        await expect(page.getByRole("menu")).toHaveCount(0);
        await page.getByTestId("projects-menu").click();
        await expect(page.getByRole("menu")).toBeVisible();
        await look("projects menu");
        await page.getByRole("menuitem", { name: /^Delete / }).first().click();
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await look("delete dialog");
        await page.getByRole("button", { name: "Delete", exact: true }).click();
        await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
        await look("message");
        expect(found).toEqual([]);
      });
    }

    test("a project from a link, its line, its menu and its dialog have no axe violation", async ({ page }) => {
      const link = `#share=${Buffer.from(JSON.stringify({ v: 1, name: "a", text: billing, architecture: { text: DEFAULT_ARCH, positions: {} } })).toString("base64url")}`;
      await page.addInitScript(() => (navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError"))));
      await seed(page, [record("a", billing)]);
      for (const side of ["model", "architecture"]) {
        await page.goto("about:blank");
        await page.goto(`./${link}&side=${side}`);
        await expect(page.getByTestId("from-link").filter({ visible: true }).first()).toContainText("already here");
        await page.evaluate(() => (location.hash = "#play=!!"));
        await expect(page.getByTestId("link-refused").filter({ visible: true }).first()).toBeVisible();
        expect(await violations(page, `${side}: the lines`)).toEqual([]);
        await page.getByTestId("projects-menu").click();
        await page.getByRole("menuitem", { name: "Copy link" }).click();
        await expect(page.getByTestId("link-dialog")).toBeVisible();
        expect(await violations(page, `${side}: the dialog`)).toEqual([]);
      }
      await seed(page, [record("a", "")], "#project=a");
      await page.getByTestId("projects-menu").click();
      await expect(page.getByRole("menuitem", { name: /^Copy link: / })).toBeVisible();
      expect((await violations(page, "the menu of an empty model")).filter((v) => !v.includes(": aria-hidden-focus at "))).toEqual([]);
      await page.keyboard.press("Escape");
      await page.getByTestId("open-files").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
      await expect(page.getByTestId("file-report")).toBeVisible();
      await page.getByTestId("file-report").evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished)));
      expect(await violations(page, "the files that were not opened")).toEqual([]);
    });

    test("a button that is on can be read under the pointer", async ({ page }) => {
      await withArchitecture(page);
      await page.getByTestId("side-switch").getByRole("button", { name: "Model" }).click();
      for (const name of ["Model", "Fit"]) {
        const button = page.getByRole("button", { name, exact: true }).filter({ visible: true });
        await button.click();
        await button.hover();
        await page.waitForTimeout(300); // the button changes colour
        // axe passes over text in exactly its background's colour.
        const [text, back] = await button.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
        expect(text, name).toBe("rgb(255, 255, 255)");
        expect(back, name).toMatch(/^rgb\(2\d, 2\d, 2\d\)$/);
      }
    });

    test("a button that is on shows the focus of the keyboard", async ({ page }) => {
      await page.goto("./");
      const button = page.getByRole("button", { name: "Fit height", pressed: true });
      const shadow = () => button.evaluate((el) => getComputedStyle(el).boxShadow);
      const rest = await shadow();
      await page.keyboard.press("Shift"); // from here on the focus is a keyboard's
      await button.focus();
      await expect.poll(shadow).toMatch(/0px 0px 0px 4px/);
      expect(rest).not.toMatch(/0px 0px 0px 4px/);
    });

    // #438: in dark, "Delete" and "Cancel" looked the same.
    test("the main button, the second one and one that is on can be told apart, also with focus and pointer", async ({ page }) => {
      await seed(page, [record("a", billing)], "#project=a");
      await page.getByRole("button", { name: "Add Screens" }).click(); // the switch between the sides comes with it
      await page.getByTestId("side-switch").getByRole("button", { name: "Model", exact: true }).click();
      const looks = async (button: Locator) => {
        const rest = await look(button);
        await button.hover();
        await page.waitForTimeout(300); // the button changes colour
        const pointer = await look(button);
        await page.mouse.move(0, 0);
        await page.keyboard.press("Shift"); // the focus of a keyboard shows its ring
        await button.focus();
        await page.waitForTimeout(300);
        const focus = await look(button);
        for (const l of [rest, pointer, focus]) {
          expect(l.words).toBeGreaterThanOrEqual(4.5);
          expect(l.edge).toBeGreaterThanOrEqual(3);
        }
        expect(focus.shadow).not.toBe(rest.shadow);
        return rest;
      };
      const second = await looks(page.getByRole("button", { name: "Format", exact: true }));
      const on = await looks(page.getByTestId("side-switch").getByRole("button", { name: "Model", exact: true }));
      // The fills of these two are close in dark, so the line tells them apart.
      expect(Math.max(contrast(on.fill, second.fill), contrast(on.line, second.line))).toBeGreaterThanOrEqual(3);
      await page.getByTestId("projects-menu").click();
      await page.getByRole("menuitem", { name: /^Rename/ }).click();
      const main = await looks(page.getByRole("dialog").getByRole("button", { name: "Rename", exact: true }));
      expect(contrast(main.fill, second.fill)).toBeGreaterThanOrEqual(3);
      await page.keyboard.press("Escape");
      await page.getByTestId("projects-menu").click();
      await page.getByRole("menuitem", { name: /^Delete / }).click();
      const dialog = page.getByRole("alertdialog");
      const [remove, cancel] = [await looks(dialog.getByRole("button", { name: "Delete" })), await looks(dialog.getByRole("button", { name: "Cancel" }))];
      expect(contrast(remove.fill, cancel.fill)).toBeGreaterThanOrEqual(3);
    });
  });
}
