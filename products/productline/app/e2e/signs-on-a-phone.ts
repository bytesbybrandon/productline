import { expect, type Page } from "@playwright/test";
import { settled } from "./settled";

/** For both apps, at 390 px with a drawing taller than the canvas: a sign hides no name if one of its three places is free of names, before and after presses. */
export async function signsLeaveNames(page: Page) {
  const signs = page.locator("[data-testid^=edge-sign-]");
  const check = async (when: string) => {
    await settled(page);
    let last = -1;
    await expect.poll(async () => {
      const now = await page.getByTestId("diagram-scroll").evaluate((el) => el.scrollTop);
      const rests = now === last;
      last = now;
      return rests;
    }, { intervals: [250] }).toBe(true);
    const found = await signs.evaluateAll((els) => {
      const { left, width } = document.querySelector("[data-testid=diagram-scroll]")!.getBoundingClientRect();
      const names = [...document.querySelectorAll(".al-node-label")].map((n) => ({ text: n.textContent, r: n.getBoundingClientRect() }));
      return els.map((el) => {
        const s = el.getBoundingClientRect();
        const hides = (x: number) => names.filter(({ r }) => r.left < x + s.width && r.right > x && r.top < s.bottom && r.bottom > s.top).map((n) => n.text);
        const places = [left + 12, left + (width - s.width) / 2, left + width - 12 - s.width];
        const y = (s.top + s.bottom) / 2, x = (s.left + s.right) / 2;
        return {
          label: el.getAttribute("aria-label"), height: s.height, hides: hides(s.left), free: places.some((p) => !hides(p).length), stands: places.some((p) => Math.abs(p - s.left) < 1),
          reach: [y - 21.5, y + 21.5].every((at) => el.contains(document.elementFromPoint(x, at))),
        };
      });
    });
    for (const s of found) {
      expect(s, `${when}: ${JSON.stringify(s)}`).toMatchObject({ height: 32, reach: true, stands: true });
      if (s.free) expect(s.hides, `${when}: ${s.label}`).toEqual([]);
    }
    return found.map((s) => s.label);
  };
  expect(await check("at first")).toHaveLength(1);
  for (const side of ["below", "above"]) {
    const sign = page.getByTestId(`edge-sign-${side}`);
    for (let i = 1; i < 9 && (await sign.count()); i++) {
      await sign.tap();
      await check(`${side}, press ${i}`);
    }
    await expect(sign).toHaveCount(0);
  }
}
