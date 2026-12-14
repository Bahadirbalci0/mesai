import { describe, expect, it } from "vitest";
import { depth, footprintDepth, toScreen, toTile } from "./iso";

describe("iso", () => {
  it("projects tiles 2:1", () => {
    expect(toScreen(0, 0)).toEqual({ x: 0, y: 0 });
    expect(toScreen(1, 0)).toEqual({ x: 16, y: 8 });
    expect(toScreen(0, 1)).toEqual({ x: -16, y: 8 });
    expect(toScreen(1, 1, 1)).toEqual({ x: 0, y: 0 });
  });

  it("round-trips screen → tile for tile centres", () => {
    for (let x = -3; x < 12; x++)
      for (let y = -3; y < 10; y++) {
        const s = toScreen(x, y);
        expect(toTile(s.x, s.y + 8)).toEqual({ x, y }); // centre of the diamond
      }
  });

  it("orders depth front-to-back", () => {
    expect(depth(2, 2)).toBeGreaterThan(depth(2, 1));
    expect(depth(1, 1, 1)).toBeGreaterThan(depth(1, 1, 0));
    expect(footprintDepth(0, 2, 1, 2)).toBe(depth(0, 3));
  });

  it("always returns integers", () => {
    const s = toScreen(0.5, 0.25, 0.3);
    expect(Number.isInteger(s.x) && Number.isInteger(s.y)).toBe(true);
  });
});
