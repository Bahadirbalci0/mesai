import { expect, test } from "@playwright/test";

test("a large context shows a warning in the list and advice in the detail panel", async ({
  page,
}) => {
  await page.goto("/?replay=context&freeze=5");
  await page.waitForFunction(() => window.__office?.ready);
  const panel = page.getByTestId("waiting-panel");
  await expect(panel.locator(".wrow")).toHaveCount(2);
  await expect(page.getByTestId("ctx-warning")).toHaveCount(0); // 63 %

  await page.goto("/?replay=context&freeze=12");
  await page.waitForFunction(() => window.__office?.ready);
  await expect(page.getByTestId("ctx-warning")).toHaveCount(1); // 88 %
  await panel.locator('.wrow[title="s-ctx"]').click();
  await expect(page.getByTestId("savings")).toContainText("yaklaşık %88 (176.0k / 200.0k)");
  await expect(page.getByTestId("ctx-advice")).toContainText("/compact");

  await page.goto("/?replay=context&freeze=30"); // compacted
  await page.waitForFunction(() => window.__office?.ready);
  await expect(panel.locator(".wrow")).toHaveCount(2);
  await expect(page.getByTestId("ctx-warning")).toHaveCount(0);
});
