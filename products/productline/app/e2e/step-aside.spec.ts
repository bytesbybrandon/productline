import { expect, test, type Page } from "@playwright/test";

// A box that nobody moved steps aside only for a box that has been dropped on a third of it or more (#543).
const places = (page: Page) =>
  page.locator("[data-node-id]").evaluateAll((all) => Object.fromEntries(all.map((n) => {
    const box = n.querySelector(".al-node-box")!;
    return [n.getAttribute("data-node-id")!, { x: Number(box.getAttribute("x")), y: Number(box.getAttribute("y")) }];
  })));
const without = (all: Record<string, unknown>, id: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));

test.beforeEach(async ({ page }) => {
  await page.goto("./app");
  await page.getByRole("tab", { name: "Model" }).click();
  await page.getByRole("button", { name: "Load" }).click();
  await page.getByRole("radio", { name: "Serverless" }).click();
  await expect(page.locator('[data-node-id$="/fn/likeTweet"]')).toBeVisible();
});

/** Two boxes above each other in one column, and how many pixels of the screen one unit of the drawing takes. */
async function two(page: Page) {
  const at = await places(page);
  const [a, b] = ["likeTweet", "retweet"].map((c) => Object.keys(at).find((id) => id.endsWith(`/fn/${c}`))!);
  const rect = (await page.locator(`[data-node-id="${a}"] .al-node-box`).boundingBox())!;
  return { at, a, b, rect, unit: rect.width / 184, apart: at[b].y - at[a].y };
}

for (const [share, dx, dy, aside] of [["a corner", 120, -40, false], ["most", 0, 0, true]] as const) {
  test(`dropped on ${share} of a box: it ${aside ? "steps aside, and one undo puts both back" : "stays"}`, async ({ page }) => {
    const { at, a, b, rect, unit, apart } = await two(page);
    const from = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // Over the other box and past it, then back: nothing else moves under the pointer.
    for (const d of [0.3, 0.6, 1, 1.3, 1]) {
      await page.mouse.move(from.x, from.y + d * apart * unit);
      expect(without(await places(page), a)).toEqual(without(at, a));
    }
    await page.mouse.move(from.x + dx * unit, from.y + (apart + dy) * unit);
    await page.mouse.up();
    await expect.poll(async () => (await places(page))[a]).not.toEqual(at[a]);
    const after = await places(page);
    expect(without(without(after, a), b)).toEqual(without(without(at, a), b));
    if (!aside) return expect(after[b]).toEqual(at[b]);
    // The place that the dropped box left is the nearest.
    expect(after[b].x).toBe(at[b].x);
    expect(Math.abs(after[b].y - at[b].y)).toBeLessThanOrEqual(apart);
    for (const [id, p] of Object.entries(after)) expect(id === b || Math.abs(p.x - after[b].x) >= 184 || Math.abs(p.y - after[b].y) >= 64, id).toBe(true);
    await page.getByRole("button", { name: "Undo (Ctrl+Z)" }).click();
    await expect.poll(() => places(page)).toEqual(at);
  });
}

test("moved with the arrow keys, a box passes over the others, and one steps aside when the focus leaves", async ({ page }) => {
  const { at, a, b, apart } = await two(page);
  const box = page.locator(`[data-node-id="${a}"]`);
  await box.focus();
  for (let y = 20; y <= apart; y += 20) {
    await box.press("ArrowDown");
    await expect.poll(async () => (await places(page))[a].y).toBe(at[a].y + y);
    expect(without(await places(page), a)).toEqual(without(at, a));
  }
  await box.blur();
  await expect.poll(async () => (await places(page))[b]).not.toEqual(at[b]);
});
