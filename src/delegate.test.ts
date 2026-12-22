import { expect, it } from "vitest";
import { delegatePrompt } from "./delegate";

it("names the target session and carries the task", () => {
  const p = delegatePrompt("arka uç", "  testleri çalıştır\n");
  expect(p).toContain('"arka uç" adlı açık oturuma');
  expect(p.endsWith("\n\ntestleri çalıştır")).toBe(true);
});
