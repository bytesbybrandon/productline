import { expect, test, type Page } from "@playwright/test";

/** Where the parts of the page are and what they look like, without what is in them. */
const parts = (page: Page) =>
  page.evaluate(() =>
    ["body", ".model-alone > header", ".mp-text", ".mp-edge", ".mp-drawing"].map((name) => {
      const el = document.querySelector(name);
      if (!el) return [name];
      const { x, y, width, height } = el.getBoundingClientRect();
      const { backgroundColor, borderBottom } = getComputedStyle(el);
      // Above the drawing's pane nothing depends on how long the text is; on a phone the text ends the page.
      const long = name === "body" || (name === ".mp-text" && innerWidth < 900);
      return [name, x, y, width, long ? null : height, backgroundColor, borderBottom];
    }));

/** #571: what stands on the page before its script has loaded is the page's own frame, at its own place. For productline and eventline's app. */
export function testsOfTheFrame(prefix: string) {
  for (const width of [390, 1280]) for (const mode of ["light", "dark"]) for (const text of ["shown", "hidden"])
    test(`at ${width} px in ${mode} with the text ${text}, the frame is there before the script and nothing jumps`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript(([p, m, hidden]) => {
        localStorage.setItem(`${p}.mode`, m);
        localStorage.setItem(`${p}.split`, "50");
        if (hidden) localStorage.setItem(`${p}.textHidden`, "on");
        const w = window as unknown as { shifts: number };
        w.shifts = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.shifts += (e as unknown as { value: number }).value))).observe({ type: "layout-shift", buffered: true });
      }, [prefix, mode, text === "hidden" ? "on" : ""]);
      let go = () => {};
      const held = new Promise<void>((done) => (go = done));
      await page.route(/\/assets\/index-[^/]*\.js$/, async (route) => { await held; await route.continue(); });
      await page.goto("./", { waitUntil: "commit" });
      await expect(page.locator(".mp-drawing")).toBeVisible();
      await expect(page.locator(".model-alone > header")).toHaveCSS("height", "56px");
      await expect(page.getByRole("button")).toHaveCount(0);
      const before = await parts(page);
      go();
      await expect(page.getByRole("button", { name: /^(Hide|Show) text$/ })).toBeVisible();
      expect(await parts(page)).toEqual(before);
      await expect(page.getByTestId("board")).toBeVisible();
      expect(await parts(page)).toEqual(before);
      expect(await page.evaluate(() => (window as unknown as { shifts: number }).shifts)).toBeLessThan(0.01);
    });

  test("an address of another side opens without the Model's frame", async ({ page }) => {
    await page.route(/\/assets\/index-[^/]*\.js$/, (route) => route.abort());
    await page.goto("./#project=a&side=architecture");
    await expect(page.locator("#root")).toBeEmpty();
  });
}
