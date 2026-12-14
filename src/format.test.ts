import { describe, expect, it } from "vitest";
import { formatTokens, timeAgo } from "./format";

describe("format", () => {
  it("formats tokens", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(1200)).toBe("1.2k");
    expect(formatTokens(1_250_000)).toBe("1.3M");
  });
  it("time ago", () => {
    expect(timeAgo(0, 30_000)).toBe("30 sn");
    expect(timeAgo(0, 180_000)).toBe("3 dk");
  });
});
