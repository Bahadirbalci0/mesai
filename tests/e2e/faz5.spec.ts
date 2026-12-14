import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(300);
}

test.describe("Faz 5: balloons, panels, alerts, mini (replay)", () => {
  test("stuck tool shows ❓ at the threshold; permission shows a raised hand everywhere", async ({
    page,
  }) => {
    // just before the watchdog threshold: no alert yet
    await open(page, "/?replay=stuck&freeze=189");
    let b = await page.evaluate(() => {
      const { sim } = window.__office!;
      return sim.balloonOf(sim.chars.get("s-stuck")!)?.icon;
    });
    expect(b).toBe("read");

    await open(page, "/?replay=stuck&freeze=191");
    b = await page.evaluate(() => {
      const { sim } = window.__office!;
      return sim.balloonOf(sim.chars.get("s-stuck")!)?.icon;
    });
    expect(b).toBe("question");

    // "Seni bekleyenler" panel groups
    const panel = page.getByTestId("waiting-panel");
    await expect(panel.locator('[data-group="onay"]')).toContainText("git push");
    await expect(panel.locator('[data-group="takili"]')).toContainText("Read 3 dk sürüyor");
    // status bar + raised hand + red vignette (auto-focus, user idle)
    await expect(page.getByTestId("waiting-count")).toHaveText("✋ 1 onay bekliyor");
    const anim = await page.evaluate(() => {
      const { sim } = window.__office!;
      return sim.visibleAnim(sim.chars.get("s-onay")!);
    });
    expect(anim).toBe("raise_hand");
    await expect(page.getByTestId("vignette")).toBeVisible();
  });

  test("clicking a character opens its detail panel", async ({ page }) => {
    await open(page, "/?replay=demo&freeze=7.5");
    const pt = await page.evaluate(() => {
      const { scene } = window.__office!;
      scene.focusChar("s-ajan-1", 3);
      scene.renderNow();
      const v = scene.characterViews.find((c) => c.sessionId === "s-ajan-1")!;
      const cam = scene.camera;
      return { x: cam.x + v.x * cam.zoom, y: cam.y + (v.y - 10) * cam.zoom };
    });
    await page.mouse.click(pt.x, pt.y);
    const d = page.getByTestId("detail-panel");
    await expect(d).toBeVisible();
    await expect(d).toContainText("s-ajan-1");
    await expect(d).toContainText("iso.ts");
  });

  test("mini window (auto mode) shows the room that waits for permission", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 220 });
    await open(page, "/?replay=stuck&freeze=191#mini");
    await expect(page.getByTestId("mini-root")).toBeVisible();
    await expect(page.locator(".mini-bar")).toContainText("ajan-ofisi");
    await expect(page.locator(".mini-bar")).toContainText("✋ 1");
    expect(await page.getByTestId("statusbar").count()).toBe(0);
  });
});
