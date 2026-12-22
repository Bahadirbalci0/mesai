import { describe, expect, it } from "vitest";
import { contextWarning, WARN_DEFAULTS } from "./contextAdvice";

describe("contextWarning", () => {
  const warn = (used: number, window: number) => contextWarning({ used, window }, WARN_DEFAULTS);
  it("warns at the percentage or the token limit, whichever comes first", () => {
    expect(warn(139_000, 200_000)).toBe(false);
    expect(warn(140_000, 200_000)).toBe(true);
    expect(warn(299_000, 1_000_000)).toBe(false);
    expect(warn(300_000, 1_000_000)).toBe(true);
  });
  it("is quiet without data", () => {
    expect(contextWarning(undefined, WARN_DEFAULTS)).toBe(false);
    expect(warn(5, 0)).toBe(false);
  });
});
