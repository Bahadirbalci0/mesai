import { describe, expect, it } from "vitest";
import { ambientTint, nightFactor, roomLightsOn } from "./daynight";

describe("day/night", () => {
  it("factor", () => {
    expect(nightFactor(12)).toBe(0);
    expect(nightFactor(23)).toBe(1);
    expect(nightFactor(19.5)).toBeCloseTo(0.5);
  });
  it("tint is white by day, darker at night", () => {
    expect(ambientTint(12)).toBe(0xffffff);
    expect(ambientTint(2)).toBeLessThan(0xffffff);
  });
  it("lights", () => {
    expect(roomLightsOn(2, 0)).toBe(false);
    expect(roomLightsOn(2, 1)).toBe(true);
    expect(roomLightsOn(12, 0)).toBe(true);
  });
});
