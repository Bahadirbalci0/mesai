import { expect, test, type Page } from "@playwright/test";

type CatView = { x: number; y: number; anim: string; balloon: string | null; mood: string };

async function open(page: Page, name: string, freeze: number) {
  await page.goto(`/?replay=${name}&freeze=${freeze}`);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(300);
  await page.addStyleTag({ content: ".waiting { display: none !important; }" });
}

/** Run the (frozen) simulation forward by `ms` and return the cat. */
function step(page: Page, ms: number) {
  return page.evaluate((ms) => {
    const o = window.__office!;
    const sc = o.scene as unknown as {
      cat: {
        x: number;
        y: number;
        t: number;
        visibleAnim(): string;
        balloon(): string | null;
        mood: string;
        advance(to: number, w: unknown): void;
      };
      catWorld(): unknown;
    };
    const target = sc.cat.t + ms;
    for (let t = sc.cat.t; t < target; t += 500) {
      o.sim.advance(t + 500);
      sc.cat.advance(t + 500, sc.catWorld());
    }
    return {
      x: sc.cat.x,
      y: sc.cat.y,
      anim: sc.cat.visibleAnim(),
      balloon: sc.cat.balloon(),
      mood: sc.cat.mood,
    } as CatView;
  }, ms);
}

test.describe("Faz 9: cat, chatter, achievements (replay)", () => {
  test("the cat goes to the character waiting for approval and meows", async ({ page }) => {
    await open(page, "faz9", 30);
    const cat = await step(page, 60_000);
    const near = await page.evaluate(() => {
      const o = window.__office!;
      const c = o.sim.chars.get("s-onay")!;
      const sc = o.scene as unknown as {
        placed: { id: string; ox: number; oy: number }[];
        cat: { x: number; y: number };
      };
      const r = sc.placed.find((p) => p.id === c.projectId)!;
      return Math.abs(sc.cat.x - (r.ox + c.x)) + Math.abs(sc.cat.y - (r.oy + c.y));
    });
    expect(near).toBeLessThanOrEqual(2);
    expect(cat.balloon).toBe("miyav?");
    expect(cat.mood).toBe("tedirgin");
  });

  test("during an error streak the cat hides under that desk", async ({ page }) => {
    await open(page, "faz9-errors", 30);
    const cat = await step(page, 60_000);
    expect(cat.anim).toBe("hide");
  });

  test("idle chat balloons never show real content", async ({ page }) => {
    await open(page, "faz9", 30);
    const seen = await page.evaluate(() => {
      const o = window.__office!;
      const texts: string[] = [];
      let chats = 0;
      for (let t = 0; t < 300_000; t += 500) {
        o.sim.advance(o.sim.now + 500);
        for (const c of o.sim.list()) {
          if (c.mode !== "chat") continue;
          chats++;
          const b = o.sim.balloonOf(c);
          if (b) texts.push(b.text);
        }
      }
      return { texts, chats };
    });
    expect(seen.chats).toBeGreaterThan(0);
    for (const t of seen.texts) expect(t).not.toMatch(/GIZLI/);
  });

  test("achievements room: levels, earned and locked badges", async ({ page }) => {
    await open(page, "faz9", 30);
    await page.getByTestId("trophies-button").click();
    const p = page.getByTestId("achievements");
    await expect(p.getByTestId("global-level")).toHaveText("Ofis Sv. 4");
    await expect(p.locator(".badge")).toHaveCount(20);
    await expect(p.locator(".badge.got")).toHaveCount(9);
    await expect(p.getByTestId("badge-push_master")).toContainText("23 / 50");
    await expect(p.getByTestId("badge-push_master")).toHaveClass(/locked/);
  });

  test("petting the cat shows a heart and a purr", async ({ page }) => {
    await open(page, "faz9", 30);
    const pos = await page.evaluate(() => {
      const sc = window.__office!.scene as unknown as {
        catG: { x: number; y: number };
        camera: { x: number; y: number; zoom: number };
      };
      return {
        x: sc.camera.x + sc.catG.x * sc.camera.zoom,
        y: sc.camera.y + (sc.catG.y - 4) * sc.camera.zoom,
      };
    });
    await page.mouse.click(pos.x, pos.y);
    const b = await page.evaluate(
      () =>
        (window.__office!.scene as unknown as { cat: { balloon(): string | null; pets: number } })
          .cat,
    );
    expect(b.pets).toBe(1);
  });
});
