import { expect, test } from "@playwright/test";

type Cam = { zoom: number; x: number; y: number };

test.describe("Faz 3 – izometrik motor (replay)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?replay=demo&freeze=2");
    await page.waitForFunction(() => window.__office?.ready);
  });

  test("replay shows three rooms", async ({ page }) => {
    await expect
      .poll(() => page.evaluate(() => window.__office!.scene.placedRooms.map((r) => r.name).sort()))
      .toEqual(["ajan-ofisi", "ev3d", "oyun"]);
  });

  test("zoom stays integer, canvas is not CSS-scaled", async ({ page }) => {
    const canvas = page.locator("canvas[data-testid=pixi-canvas]");
    const box = (await canvas.boundingBox())!;
    const zooms: number[] = [];
    for (const dy of [-100, -100, -100, -100, 100, 100, 100, 100]) {
      await page.mouse.move(box.x + box.width / 2 + 13, box.y + box.height / 2 + 7);
      await page.mouse.wheel(0, dy);
      await page.waitForTimeout(50);
      const c = await page.evaluate(() => window.__office!.scene.camera as Cam);
      expect(Number.isInteger(c.zoom) && Number.isInteger(c.x) && Number.isInteger(c.y)).toBe(true);
      zooms.push(c.zoom);
    }
    expect(Math.max(...zooms)).toBe(4);
    expect(Math.min(...zooms)).toBe(1);
    const dims = await canvas.evaluate((el: HTMLCanvasElement) => [
      el.width,
      el.clientWidth,
      el.height,
      el.clientHeight,
    ]);
    expect(dims[0]).toBe(dims[1]);
    expect(dims[2]).toBe(dims[3]);
  });

  test("pixel-perfect: screenshot at 2× and 3× consists of uniform zoom×zoom blocks", async ({
    page,
  }) => {
    // measure the scene only: hide DOM overlays (panels, status bar) above the canvas
    await page.addStyleTag({
      content: ".waiting, .statusbar, .toolbar, .vignette, .debug { display: none !important; }",
    });
    for (const zoom of [2, 3]) {
      await page.evaluate((z) => {
        const s = window.__office!.scene;
        s.setCamera({ zoom: z, x: 400, y: 100 });
        s.renderNow();
      }, zoom);
      await page.waitForTimeout(150);
      const png = await page.screenshot({ clip: { x: 300, y: 150, width: 1200, height: 690 } });
      const res = await page.evaluate(
        async ({ b64, z }) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          // blocks start where the canvas starts: 400 % z on screen, minus the clip origin 300
          const ox = ((((400 % z) - 300) % z) + z) % z;
          const oy = ((((100 % z) - 150) % z) + z) % z;
          let bad = 0,
            blocks = 0;
          for (let y = oy; y + z <= c.height; y += z)
            for (let x = ox; x + z <= c.width; x += z) {
              const a = (y * c.width + x) * 4;
              let ok = true;
              for (let j = 0; j < z && ok; j++)
                for (let i = 0; i < z && ok; i++) {
                  const b = ((y + j) * c.width + x + i) * 4;
                  ok = d[a] === d[b] && d[a + 1] === d[b + 1] && d[a + 2] === d[b + 2];
                }
              if (!ok) bad++;
              blocks++;
            }
          return { bad, blocks };
        },
        { b64: png.toString("base64"), z: zoom },
      );
      expect(res.blocks).toBeGreaterThan(10000);
      expect(res.bad, `zoom ${zoom}: ${JSON.stringify(res)}`).toBe(0);
    }
  });
});
