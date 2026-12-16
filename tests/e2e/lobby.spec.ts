import { expect, test } from "@playwright/test";

test.describe("lobby break and agents panel", () => {
  test("idle agents go down to the lobby and sit in front of the sofa", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto("/?replay=faz9&freeze=9");
    await page.waitForFunction(() => window.__office?.ready);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const o = window.__office!;
      const t0 = o.sim.now;
      for (let t = t0; t < t0 + 205_000; t += 500) o.sim.advance(t + 500);
      const sc = o.scene as unknown as { syncChars(n: number): void; clock(): number };
      sc.syncChars(sc.clock());
      return o.sim.list().map((c) => ({ id: c.id, lobby: c.lobby, mode: c.mode }));
    });
    // the two idle "sohbet" agents are in the lobby, the one waiting for approval stays at its desk
    expect(
      r
        .filter((c) => c.lobby)
        .map((c) => c.id)
        .sort(),
    ).toEqual(["s-a", "s-b"]);
    expect(r.find((c) => c.id === "s-onay")!.lobby).toBe(false);
    const z = await page.evaluate(() => {
      const sc = window.__office!.scene as unknown as {
        views: Map<string, { g: { zIndex: number } }>;
        decorDepth: Map<string, number>;
      };
      const c = window.__office!.sim.chars.get("s-a")!;
      const seat = sc.decorDepth.get(`${Math.round(c.x)},${Math.round(c.y)}`);
      return { char: sc.views.get("s-a")!.g.zIndex, seat };
    });
    if (z.seat !== undefined) expect(z.char).toBeGreaterThan(z.seat);
  });

  test("Ajanlar lists agents with what they do", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto("/?replay=demo&freeze=2");
    await page.waitForFunction(() => window.__office?.ready);
    await page.getByTestId("agents-button").click();
    const panel = page.getByTestId("agents-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId("agent-visual-qa")).toContainText("görsel kalite");
    await expect(panel.getByTestId("agent-Explore")).toContainText("yerleşik");
    await panel.getByLabel("Ajan ara").fill("explore");
    await expect(panel.getByTestId("agent-visual-qa")).toHaveCount(0);
    await panel.getByLabel("Ajan ara").fill("");
    await page.screenshot({ path: "test-results/agents-panel.png" });
  });
});
