import { describe, expect, it } from "vitest";
import { clampZoom, fit, pan, zoomAt } from "./camera";

describe("camera", () => {
  it("only integer zoom levels 1..4", () => {
    expect(clampZoom(0)).toBe(1);
    expect(clampZoom(2.4)).toBe(2);
    expect(clampZoom(9)).toBe(4);
  });

  it("zoom keeps the cursor point fixed and stays integer", () => {
    const c = zoomAt({ zoom: 1, x: 100, y: 50 }, 1, 300, 200);
    expect(c.zoom).toBe(2);
    expect((300 - c.x) / c.zoom).toBe(300 - 100);
    expect(Number.isInteger(c.x) && Number.isInteger(c.y)).toBe(true);
    expect(zoomAt({ zoom: 4, x: 0, y: 0 }, 1, 10, 10).zoom).toBe(4);
  });

  it("pan rounds", () => {
    expect(pan({ zoom: 2, x: 0, y: 0 }, 1.6, -2.4)).toEqual({ zoom: 2, x: 2, y: -2 });
  });

  it("fit picks the largest integer zoom", () => {
    const c = fit({ x: 0, y: 0, w: 300, h: 200 }, 1000, 700);
    expect(c.zoom).toBe(3);
    expect(c.x).toBe(50);
  });
});
