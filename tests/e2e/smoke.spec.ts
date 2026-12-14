import { expect, test } from "@playwright/test";

test("pixi canvas renders", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("canvas[data-testid=pixi-canvas]")).toBeVisible();
});
