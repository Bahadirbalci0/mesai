import { describe, expect, it } from "vitest";
import { reduceRooms } from "./office";

describe("office store", () => {
  it("creates rooms dynamically and tracks sessions", () => {
    let r = reduceRooms(
      {},
      { kind: "session_start", sessionId: "s1", projectId: "c:/x/ev3d", cwd: "C:\\x\\ev3d" },
      5,
    );
    expect(r["c:/x/ev3d"].name).toBe("ev3d");
    r = reduceRooms(
      r,
      { kind: "tool_start", sessionId: "s1", projectId: "c:/x/ev3d", agentId: "a" },
      9,
    );
    expect(r["c:/x/ev3d"].sessions).toEqual(["s1"]);
    expect(r["c:/x/ev3d"].lastActivity).toBe(9);
    r = reduceRooms(r, { kind: "session_end", sessionId: "s1", projectId: "c:/x/ev3d" }, 10);
    expect(r["c:/x/ev3d"].sessions).toEqual([]);
  });
});
