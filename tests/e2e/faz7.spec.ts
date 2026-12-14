import { expect, test, type Page } from "@playwright/test";

async function bin(page: Page, freeze: number) {
  await page.goto(`/?replay=context&freeze=${freeze}`);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(300);
  await page.addStyleTag({ content: ".waiting { display: none !important; }" });
  return page.evaluate(() => {
    const { scene } = window.__office!;
    scene.focusProject("ajan-ofisi", 4);
    scene.renderNow();
    const g = scene.app.stage.getChildByLabel("bin:s-ctx", true)!;
    const cam = scene.camera;
    return {
      x: cam.x + g.x * cam.zoom,
      y: cam.y + (g.y - 5) * cam.zoom,
      fill: scene.binFill("s-ctx"),
    };
  });
}

test.describe("Faz 7: usage panel, wall board, context bin (replay)", () => {
  test("context bin: fill from the last main message, hover text, overflow, empty after compaction", async ({
    page,
  }) => {
    let b = await bin(page, 5);
    expect(b.fill!.ratio).toBeCloseTo(0.63);
    await page.mouse.move(b.x, b.y);
    await expect(page.getByTestId("scene-tip")).toHaveText("Bağlam: yaklaşık %63 (126k / 200k)");

    b = await bin(page, 12);
    expect(b.fill!.ratio).toBeCloseTo(0.88);

    // PreCompact: the character presses the bin; PostCompact: the bin is empty
    await bin(page, 22);
    const c = await page.evaluate(() => {
      const ch = window.__office!.sim.chars.get("s-ctx")!;
      return [ch.place, window.__office!.sim.visibleAnim(ch)];
    });
    expect(c).toEqual(["çöp kutusu", "press_button"]);
    b = await bin(page, 30);
    expect(b.fill!.ratio).toBe(0);
    b = await bin(page, 41);
    expect(b.fill!.ratio).toBeCloseTo(0.11);
  });

  test("wall board shows today's tokens shortened", async ({ page }) => {
    await bin(page, 5);
    const drawn = await page.evaluate(() => {
      const g = window.__office!.scene.app.stage.getChildByLabel("board:ajan-ofisi", true);
      return !!g;
    });
    expect(drawn).toBe(true);
    // formatTokens(1_234_567)
    expect(
      await page.evaluate(
        () =>
          (
            window.__office!.scene as unknown as { boards: Map<string, { drawn: string }> }
          ).boards.get("ajan-ofisi")!.drawn,
      ),
    ).toBe("1.2M");
  });

  test("usage panel: totals, stacked bars, project table, heatmap", async ({ page }) => {
    await bin(page, 5);
    await page.getByTestId("usage-button").click();
    const panel = page.getByTestId("usage-panel");
    await expect(panel).toContainText("Son 7 gün");
    await expect(panel.locator(".tile").first()).toContainText("Bugün");
    const rows = panel.getByTestId("usage-table").locator("tbody tr");
    await expect(rows).toHaveCount(6);
    await expect(rows.first()).toContainText("ajan-ofisi");
    // four coloured series + "Diğer (2)" in the legend
    await expect(panel.locator(".legend span")).toHaveCount(5);
    await expect(panel.locator(".legend")).toContainText("Diğer (2)");
    // hover tooltip on a bar
    await panel.locator(".chart svg g").nth(2).hover();
    await expect(panel.locator(".chart .tip").first()).toContainText("10.12");
  });
});
