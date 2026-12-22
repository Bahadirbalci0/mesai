import { expect, test } from "@playwright/test";

test("switching to English reloads the UI in English and remembers it", async ({ page }) => {
  await page.goto("/?replay=demo&freeze=22");
  await page.getByTestId("settings-button").click();
  await page.getByTestId("lang").selectOption("en");
  await expect(page.getByTestId("settings-button")).toHaveText("⚙ Settings");
  await expect(page.getByTestId("statusbar")).toContainText("Active sessions");
  await expect(page.getByTestId("waiting-panel")).toContainText("Needs approval");
  await expect(page.getByTestId("waiting-panel")).toContainText("Approve: git push");
  // demo news and agent descriptions are Turkish data; the panels around them are not
  for (const [b, text] of [
    ["usage-button", "Tokens and usage"],
    ["trophies-button", "Office Lv."],
    ["agents-button", "The subagents Claude Code can use"],
    ["gazette-button", "OFFICE GAZETTE"],
  ]) {
    await page.getByTestId(b).click();
    await expect(page.locator(".debug")).toContainText(text);
    await page.getByTestId(b).click();
  }
  await page.reload();
  await expect(page.getByTestId("settings-button")).toHaveText("⚙ Settings");
  await page.getByTestId("settings-button").click();
  await page.getByTestId("lang").selectOption("tr");
  await expect(page.getByTestId("settings-button")).toHaveText("⚙ Ayarlar");
});

test("an English system starts in English", async ({ browser }) => {
  const page = await browser.newPage({ locale: "en-US" });
  await page.goto("/?replay=demo&freeze=2");
  await expect(page.getByTestId("settings-button")).toHaveText("⚙ Settings");
  await page.close();
});
