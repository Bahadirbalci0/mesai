import { describe, expect, it } from "vitest";
import { estimateCost } from "./usageCost";

describe("estimateCost", () => {
  const models = [
    {
      model: "claude-opus-5-5",
      kinds: { input: 1_000_000, output: 2_000_000, cacheCreate: 0, cacheRead: 10_000_000 },
    },
    { model: "other", kinds: { input: 5, output: 5, cacheCreate: 5, cacheRead: 5 } },
  ];
  it("is null with an empty price table", () => {
    expect(estimateCost(models, {})).toBeNull();
  });
  it("uses exact names or prefixes, per million tokens", () => {
    expect(
      estimateCost(models, { "claude-opus": { input: 5, output: 25, cacheRead: 0.5 } }),
    ).toBeCloseTo(60);
  });
});
