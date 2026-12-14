import { expect, test } from "@playwright/test";

type CharInfo = { id: string; room: string; x: number; y: number; anim: string; place: string };

async function charsAt(page: import("@playwright/test").Page, freeze: number) {
  await page.goto(`/?replay=demo&freeze=${freeze}`);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(200);
  return page.evaluate(() => {
    const o = window.__office!;
    const list: CharInfo[] = o.sim.list().map((c) => ({
      id: c.sessionId,
      room: c.projectId,
      x: c.x,
      y: c.y,
      anim: o.sim.visibleAnim(c),
      place: c.place,
    }));
    return { list, drawn: o.scene.characterViews.length };
  });
}

test.describe("Faz 4: characters (replay)", () => {
  test("characters walk to the station of their tool and leave on session_end", async ({
    page,
  }) => {
    const byId = (l: CharInfo[], id: string) => l.find((c) => c.id === id);

    let r = await charsAt(page, 4);
    expect(byId(r.list, "s-ev3d-1")).toMatchObject({ place: "kitaplık", anim: "read" });
    expect(r.drawn).toBe(r.list.length);

    r = await charsAt(page, 7.5);
    expect(byId(r.list, "s-ajan-1")).toMatchObject({ place: "masa", anim: "sit_type" });

    r = await charsAt(page, 56);
    expect(byId(r.list, "s-ajan-1")).toMatchObject({
      place: "test tezgâhı",
      anim: "press_button",
    });

    r = await charsAt(page, 62);
    // never-seen MCP server → big screen, no code change
    expect(byId(r.list, "s-ajan-1")).toMatchObject({ place: "büyük ekran" });

    r = await charsAt(page, 21);
    expect(byId(r.list, "s-oyun-1")).toMatchObject({ anim: "raise_hand" });

    r = await charsAt(page, 90);
    expect(byId(r.list, "s-ev3d-2")).toBeUndefined(); // session_end at 45 → walked out
    expect(byId(r.list, "s-ajan-1")).toBeUndefined(); // session_end at 70
    expect(byId(r.list, "s-ev3d-1")).toMatchObject({ place: "kahve makinesi", anim: "drink" });
  });
});
