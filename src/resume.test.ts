import { expect, it } from "vitest";
import { resumeCommand } from "./resume";

it("quotes the folder for the shell of its system", () => {
  expect(resumeCommand("s1", "")).toBe("claude --resume s1");
  expect(resumeCommand("s1", "C:\\a b\\it's")).toBe("cd 'C:\\a b\\it''s'; claude --resume s1");
  expect(resumeCommand("s1", "/home/it's")).toBe("cd '/home/it'\\''s'; claude --resume s1");
});
