import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, freeze: number) {
  await page.goto(`/?replay=subagents&freeze=${freeze}`);
  await page.waitForFunction(() => window.__office?.ready);
  await page.waitForTimeout(300);
  // the waiting panel covers part of the canvas; these checks are about the scene
  await page.addStyleTag({ content: ".waiting { display: none !important; }" });
  return page.evaluate(() => {
    const { scene } = window.__office!;
    scene.focusProject("ev3d", 4);
    scene.renderNow();
    const cam = scene.camera;
    const at = (id: string) => {
      const v = scene.characterViews.find((c) => c.sessionId === id);
      return v ? { x: cam.x + v.x * cam.zoom, y: cam.y + (v.y - 8) * cam.zoom } : null;
    };
    return {
      boss: at("s-ev3d-boss"),
      gp: at("s-ev3d-boss#a-gp"),
      vqa: at("s-ev3d-boss#a-vqa"),
    };
  });
}

const subs = (page: Page) =>
  page.evaluate(() => {
    const { sim } = window.__office!;
    return sim
      .subagentsOf("s-ev3d-boss")
      .filter((c) => c.mode !== "leaving")
      .map((c) => [c.agentType, c.parentId, c.place])
      .sort();
  });

test.describe("Faz 6: subagent characters (replay)", () => {
  test("four subagents (one nested) are tracked at once; their tools move only them", async ({
    page,
  }) => {
    await open(page, 8);
    expect(await subs(page)).toEqual([
      ["Explore", "s-ev3d-boss", "patronun yanı"],
      ["data-qa", "s-ev3d-boss", "test tezgâhı"],
      ["general-purpose", "s-ev3d-boss#a-exp", "patronun yanı"],
      ["visual-qa", "s-ev3d-boss", "kitaplık"],
    ]);
    const labels = await page.evaluate(() =>
      window
        .__office!.scene.app.stage.getChildrenByLabel(/^agent-label:/, true)
        .map((g) => g.label)
        .sort(),
    );
    expect(labels).toHaveLength(4);
    // the boss is still at the big screen (its own Agent tool), not at a subagent's station
    const boss = await page.evaluate(() => window.__office!.sim.chars.get("s-ev3d-boss")!.place);
    expect(boss).toBe("büyük ekran");
  });

  test("team lines appear only on hover, between the right parent and child", async ({ page }) => {
    const pos = await open(page, 10);
    const lines = () =>
      page.evaluate(() => {
        window.__office!.scene.renderNow();
        return window.__office!.scene.teamLines.pairs.map((p) => p.join(">")).sort();
      });
    expect(await lines()).toEqual([]);
    await page.mouse.move(pos.boss!.x, pos.boss!.y);
    await page.waitForTimeout(100);
    expect(await lines()).toEqual([
      "s-ev3d-boss#a-dqa>s-ev3d-boss",
      "s-ev3d-boss#a-exp>s-ev3d-boss",
      "s-ev3d-boss#a-gp>s-ev3d-boss#a-exp",
      "s-ev3d-boss#a-vqa>s-ev3d-boss",
    ]);
    // hovering the nested subagent: only its chain up to the boss
    await page.mouse.move(pos.gp!.x, pos.gp!.y);
    await page.waitForTimeout(100);
    expect(await lines()).toEqual([
      "s-ev3d-boss#a-exp>s-ev3d-boss",
      "s-ev3d-boss#a-gp>s-ev3d-boss#a-exp",
    ]);
    await page.mouse.move(5, 880);
    await page.waitForTimeout(450);
    expect(await lines()).toEqual([]);
  });

  test("a finished subagent leaves a report sheet and walks out; Ekip lists the team", async ({
    page,
  }) => {
    await open(page, 17.5);
    const papers = await page.evaluate(() =>
      window.__office!.sim.papers.map((p) => p.agentType).sort(),
    );
    expect(papers).toEqual(["general-purpose", "visual-qa"]);
    const leaving = await page.evaluate(() => {
      const c = window.__office!.sim.chars.get("s-ev3d-boss#a-vqa");
      return c ? c.mode : "gone";
    });
    expect(["leaving", "gone"]).toContain(leaving);

    // click the visual-qa sheet → its summary
    const pt = await page.evaluate(() => {
      const { scene } = window.__office!;
      const g = scene.app.stage.getChildByLabel("paper:s-ev3d-boss#a-vqa", true)!;
      const cam = scene.camera;
      return { x: cam.x + g.x * cam.zoom, y: cam.y + g.y * cam.zoom };
    });
    await page.mouse.click(pt.x, pt.y);
    await expect(page.getByTestId("paper-text")).toContainText("5 kare kontrol edildi");

    // after the turn every subagent is gone; the boss's panel shows the four runs
    const end = await open(page, 60);
    expect(await subs(page)).toEqual([]);
    await page.mouse.click(end.boss!.x, end.boss!.y);
    const team = page.getByTestId("team");
    await expect(team.locator("tr")).toHaveCount(4);
    await expect(team).toContainText("visual-qa");
    await expect(team).toContainText("alt ajanın alt ajanı");
  });
});
