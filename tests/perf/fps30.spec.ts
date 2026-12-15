import { expect, test } from "@playwright/test";

// §12 budget: 30 characters at 60 fps. Replay with 30 sessions in 8 rooms, every agent walking
// between stations; measures rAF frame rate and the scene's own render cost for 10 s.
// Run: pnpm exec playwright test --config tests/perf/playwright.perf.config.ts
test("30 characters: frame rate and render cost", async ({ page }) => {
  await page.goto("/?replay=perf30");
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForFunction(
    () => window.__office!.sim.list().filter((c) => !c.gone).length >= 30,
    null,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(3000);
  const r = await page.evaluate(async () => {
    const sc = window.__office!.scene as unknown as { renderNow(): void };
    const orig = sc.renderNow.bind(sc);
    const costs: number[] = [];
    sc.renderNow = () => {
      const t = performance.now();
      orig();
      costs.push(performance.now() - t);
    };
    const frames: number[] = [];
    const t0 = performance.now();
    await new Promise<void>((done) => {
      const f = (t: number) => {
        frames.push(t);
        if (t - t0 < 10_000) requestAnimationFrame(f);
        else done();
      };
      requestAnimationFrame(f);
    });
    sc.renderNow = orig;
    const gaps = frames.slice(1).map((t, i) => t - frames[i]);
    gaps.sort((a, b) => a - b);
    costs.sort((a, b) => a - b);
    const chars = window.__office!.sim.list().filter((c) => !c.gone).length;
    const walking = window.__office!.sim.list().filter((c) => c.path.length > 0).length;
    return {
      chars,
      walking,
      fps: (frames.length - 1) / ((frames[frames.length - 1] - frames[0]) / 1000),
      p95FrameMs: gaps[Math.floor(gaps.length * 0.95)],
      renders: costs.length,
      renderAvgMs: costs.reduce((a, b) => a + b, 0) / Math.max(1, costs.length),
      renderP95Ms: costs[Math.floor(costs.length * 0.95)] ?? 0,
    };
  });
  console.log("PERF30", JSON.stringify(r));
  expect(r.chars).toBeGreaterThanOrEqual(30);
  expect(r.fps).toBeGreaterThan(55);
});
