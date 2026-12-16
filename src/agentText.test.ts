import { describe, expect, it } from "vitest";
import { cleanDescription } from "./agentText";

describe("cleanDescription", () => {
  it("drops example blocks and markup, keeps one paragraph", () => {
    expect(
      cleanDescription(
        "Use this agent to review.\\n\\n<example>Context: x\\nuser: y</example> Also <b>bold</b>.",
      ),
    ).toBe("Use this agent to review. Also bold .");
  });
});
