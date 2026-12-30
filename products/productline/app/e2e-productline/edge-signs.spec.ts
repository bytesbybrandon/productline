import { test, expect } from "@playwright/test";
import { signsLeaveNames } from "../e2e/signs-on-a-phone";
import { example, record, seed } from "./helpers";

// Issue 516: the signs for boxes out of view, in productline's Architecture.
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("on a phone no sign hides a name that it could leave in view, before and after a press", async ({ page }) => {
  await seed(page, [record("a", example("twitter-pure.dsl"), { project: { v: 1, architecture: { on: true, rev: 1, text: "arch 1\nstyle eda event-sourced microservices\n" } } })], "#project=a&side=architecture");
  await expect(page.getByTestId("edge-sign-below")).toBeVisible();
  await signsLeaveNames(page);
});
