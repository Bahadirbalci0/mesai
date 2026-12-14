import { expect, test, type Page } from "@playwright/test";

type SceneInternals = {
  boardViews: Map<string, { g: { x: number; y: number; getLocalBounds(): Bounds } }>;
  stand: { x: number; y: number; getLocalBounds(): Bounds };
  camera: { x: number; y: number; zoom: number };
};
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

async function open(page: Page, freeze: number) {
  await page.goto(`/?replay=boards&freeze=${freeze}`);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(300);
  await page.addStyleTag({ content: ".waiting { display: none !important; }" });
  await page.evaluate(() => {
    window.__office!.scene.focusProject("ev3d", 3);
    window.__office!.scene.renderNow();
  });
}

/** Screen point of the centre of a board or the newspaper stand. */
function centre(page: Page, what: "board" | "stand") {
  return page.evaluate((what) => {
    const sc = window.__office!.scene as unknown as SceneInternals;
    const g = what === "board" ? sc.boardViews.get("ev3d")!.g : sc.stand;
    const b = g.getLocalBounds();
    const cam = sc.camera;
    return {
      x: cam.x + (g.x + (b.minX + b.maxX) / 2) * cam.zoom,
      y: cam.y + (g.y + (b.minY + b.maxY) / 2) * cam.zoom,
    };
  }, what);
}

test.describe("Faz 8: project boards, celebrations, gazette (replay)", () => {
  test("wall board opens the phase list, open issues and git state", async ({ page }) => {
    await open(page, 5);
    const c = await centre(page, "board");
    await page.mouse.move(c.x, c.y);
    await expect(page.getByTestId("scene-tip")).toContainText("Faz 8/9 bitti");
    await page.mouse.click(c.x, c.y);
    const v = page.getByTestId("board-view");
    await expect(v).toContainText("Fazlar: 8/9 bitti");
    await expect(v.getByTestId("phase-list").locator("tr")).toHaveCount(9);
    await expect(v.locator('tr[data-status="active"]')).toContainText("Faz 8");
    await expect(v.getByTestId("issues").locator("li")).toHaveCount(2);
    await expect(v.getByTestId("git-info")).toContainText("3 dosya");
    await expect(v.getByTestId("git-info")).toContainText("↑1 ileri");
  });

  test("commit rings the bell, push launches the rocket, a finished phase gets a banner", async ({
    page,
  }) => {
    const state = () =>
      page.evaluate(() => {
        const { scene, sim } = window.__office!;
        return {
          fx: scene.activeEffects().map((e) => e.kind),
          anim: sim.visibleAnim(sim.chars.get("s-b1")!),
        };
      });
    await open(page, 5);
    expect((await state()).fx).toEqual([]);
    await open(page, 11);
    expect((await state()).fx).toEqual(["commit"]);
    await open(page, 21.6);
    expect(await state()).toEqual({ fx: ["push"], anim: "cheer" });
    await open(page, 32);
    expect((await state()).fx).toEqual(["phase_done"]);
    await page.mouse.click(...(Object.values(await centre(page, "board")) as [number, number]));
    await expect(page.getByTestId("board-view")).toContainText("Fazlar: 9/9 bitti");
    await open(page, 40);
    expect((await state()).fx).toEqual([]);
  });

  test("newspaper stand opens today's gazette with the economy box and archive arrows", async ({
    page,
  }) => {
    await open(page, 5);
    await page.evaluate(() => window.__office!.scene.focusBuilding());
    await page.evaluate(() => window.__office!.scene.renderNow());
    const s = await centre(page, "stand");
    await page.mouse.click(s.x, s.y);
    const g = page.getByTestId("gazette-panel");
    await expect(g).toContainText("OFİS GAZETESİ");
    await expect(g.getByTestId("gazette-date")).toHaveText("14 Aralık 2026 · Sayı 3");
    await expect(g.getByTestId("headline")).toHaveText("ev3d odasında Faz 8 tamamlandı!");
    await expect(g.locator("article")).toHaveCount(6);
    await expect(g.getByTestId("economy")).toContainText("104.0M token · 401 mesaj · 5 oturum");
    await expect(g.getByRole("button", { name: "▶" })).toBeDisabled();
    await g.getByRole("button", { name: "◀" }).click();
    await expect(g.getByTestId("no-issue")).toBeVisible();
    await expect(g.getByTestId("gazette-date")).toContainText("13 Aralık 2026");
  });
});
