import { expect, test } from "@playwright/test";

// §12 "olay → ekranda görünme < 200 ms", window side: an event arrives (sim.apply + wake, as the
// live listener does) → the next drawn frame shows the balloon. The hook → window part is measured
// on the real app (docs/ILERLEME.md, Faz 11).
test("event to drawn frame", async ({ page }) => {
  await page.goto("/?replay=demo");
  await page.waitForFunction(() => window.__office?.ready);
  test.setTimeout(90_000);
  const ms = await page.evaluate(async () => {
    const o = window.__office!;
    const sc = o.scene as unknown as { renderNow(): void; wake(): void; frozen: boolean };
    const out: number[] = [];
    await new Promise((r) => setTimeout(r, 13_000)); // demo sessions are in the office
    const c0 = o.sim.list().find((c) => !c.agentId && !c.gone)!;
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 120));
      const t0 = performance.now();
      const drawn = new Promise<number>((done) => {
        const orig = sc.renderNow.bind(sc);
        sc.renderNow = () => {
          orig();
          sc.renderNow = orig;
          done(performance.now() - t0);
        };
      });
      const s = o.sim as unknown as { apply(e: object, ts: number): void; now: number };
      s.apply(
        {
          kind: i % 2 ? "tool_ok" : "tool_start",
          sessionId: c0.sessionId,
          projectId: c0.projectId,
          cwd: "",
          source: "hook",
          tool: { name: "Read", category: "read", summary: `olcum${i}.ts` },
          toolUseId: `l${i >> 1}`,
        },
        s.now,
      );
      sc.wake();
      out.push(await drawn);
    }
    out.sort((a, b) => a - b);
    return { median: out[10], max: out[19] };
  });
  console.log("LATENCY", JSON.stringify(ms));
  expect(ms.max).toBeLessThan(150);
});
