import { describe, expect, it } from "vitest";
import { isTempRoom, parseOverrides } from "./roomPrefs";

describe("hidden rooms", () => {
  it("treats temporary folders as throw-away sessions", () => {
    expect(isTempRoom("c:/users/mfa/appdata/local/temp/claude/s/1/scratchpad/hooktest")).toBe(true);
    expect(isTempRoom("C:\\Users\\x\\AppData\\Local\\Temp\\kabul4")).toBe(true);
    expect(isTempRoom("/tmp/try")).toBe(true);
    expect(isTempRoom("c:/users/mfa/desktop/ajan-ofisi")).toBe(false);
    // Claude desktop scratch workspaces are real conversations: they keep their room
    expect(
      isTempRoom("c:/users/mfa/appdata/local/claude-data/x/scratch-workspaces/a/scratch-1"),
    ).toBe(false);
  });

  it("keeps the hidden flag and drops junk", () => {
    expect(parseOverrides('{"a":{"hidden":true},"b":{"hidden":"yes"}}')).toEqual({
      a: { hidden: true },
    });
  });
});
