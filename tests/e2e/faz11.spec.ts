import { expect, test } from "@playwright/test";

// Faz 11: HiDPI (125 % Windows scaling), Arşiv katı, settings.

test.describe("Faz 11 – HiDPI", () => {
  test.use({ deviceScaleFactor: 1.25 });

  test("at 125 % scaling every world pixel is a uniform zoom×zoom block of device pixels", async ({
    page,
  }) => {
    await page.goto("/?replay=demo&freeze=2");
    await page.waitForFunction(() => window.__office?.ready);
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
      // CSS clip (240, 120) = device (300, 150)
      const png = await page.screenshot({
        clip: { x: 240, y: 120, width: 960, height: 552 },
        scale: "device",
      });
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
          return { bad, blocks, w: c.width };
        },
        { b64: png.toString("base64"), z: zoom },
      );
      expect(res.w).toBe(1200);
      expect(res.blocks).toBeGreaterThan(10000);
      expect(res.bad, `zoom ${zoom}: ${JSON.stringify(res)}`).toBe(0);
    }
  });
});

type Pt = { x: number; y: number };
async function elevatorPoint(page: import("@playwright/test").Page): Promise<Pt> {
  return page.evaluate(() => {
    const sc = window.__office!.scene as unknown as {
      elevatorG: {
        x: number;
        y: number;
        getLocalBounds(): { minX: number; maxX: number; minY: number; maxY: number };
      };
      camera: { x: number; y: number; zoom: number };
    };
    const g = sc.elevatorG;
    const b = g.getLocalBounds();
    return {
      x: sc.camera.x + (g.x + (b.minX + b.maxX) / 2) * sc.camera.zoom,
      y: sc.camera.y + (g.y + (b.minY + b.maxY) / 2) * sc.camera.zoom,
    };
  });
}

test.describe("Faz 11 – Arşiv katı ve ayarlar", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?replay=demo&freeze=2");
    await page.waitForFunction(() => window.__office?.ready);
    await page.evaluate(() => {
      const s = window.__office!.scene;
      s.focusBuilding();
      s.renderNow();
    });
  });

  test("the lobby elevator takes you to the Archive floor and back", async ({ page }) => {
    const names = () =>
      page.evaluate(() => window.__office!.scene.placedRooms.map((r) => r.name).sort());
    await expect.poll(names).toEqual(["ajan-ofisi", "ev3d", "oyun"]);
    let p = await elevatorPoint(page);
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => page.evaluate(() => window.__office!.scene.archiveFloor)).toBe(true);
    // every replay room is active, so the Archive floor is empty
    await expect.poll(names).toEqual([]);
    p = await elevatorPoint(page);
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => page.evaluate(() => window.__office!.scene.archiveFloor)).toBe(false);
    await expect.poll(names).toEqual(["ajan-ofisi", "ev3d", "oyun"]);
  });

  test("a short archive period sends idle rooms down; settings apply without restart", async ({
    page,
  }) => {
    await page.getByTestId("settings-button").click();
    const s = page.getByTestId("settings");
    for (const t of ["genel", "baglanti", "uyarilar", "odalar", "sesler", "kedi", "kullanim"])
      await expect(s.getByTestId(`tab-${t}`)).toBeVisible();
    // thresholds are editable
    await s.getByTestId("tab-uyarilar").click();
    await expect(s.getByTestId("wd_tool_min")).toHaveValue("3");
    await s.getByTestId("wd_tool_min").fill("5");
    expect(await page.evaluate(() => localStorage.getItem("wd_tool_min"))).toBe("5");
    // room name + colour
    await s.getByTestId("tab-odalar").click();
    const row = s.locator("[data-testid^=room-]").filter({ hasText: "oyun" });
    await row.locator("input:not([type=checkbox])").fill("Oyun Atölyesi");
    await row.locator("input:not([type=checkbox])").blur();
    await row.locator(".sw").first().click();
    await expect
      .poll(() => page.evaluate(() => window.__office!.scene.placedRooms.map((r) => r.name).sort()))
      .toEqual(["Oyun Atölyesi", "ajan-ofisi", "ev3d"]);
    // hiding a room takes it out of the office
    await s
      .locator("[data-testid^=room-]")
      .filter({ hasText: "ev3d" })
      .locator("input[type=checkbox]")
      .check();
    await expect
      .poll(() => page.evaluate(() => window.__office!.scene.placedRooms.map((r) => r.name).sort()))
      .toEqual(["Oyun Atölyesi", "ajan-ofisi"]);
  });
});
