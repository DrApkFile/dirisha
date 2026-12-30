import { describe, expect, it } from "vitest";
import { selectTranscript } from "./select";

describe("choosing between two recognitions of the same clip", () => {
  it("prefers the one with fewer unknown items", () => {
    const s = selectTranscript([
      { model: "a", text: "Can I have a discussion?", confidence: 0.9 },
      { model: "b", text: "Can I have a burger?", confidence: 0.4 },
    ]);
    expect(s.chosen.model).toBe("b");
    expect(s.disagree).toBe(true);
  });
  it("then the one with more ticket lines", () => {
    const s = selectTranscript([
      { model: "a", text: "A burger.", confidence: 0.9 },
      { model: "b", text: "A burger and a water.", confidence: 0.5 },
    ]);
    expect(s.chosen.model).toBe("b");
  });
  it("then the higher confidence, and says nothing when both agree", () => {
    const s = selectTranscript([
      { model: "a", text: "A burger.", confidence: 0.4 },
      { model: "b", text: "One burger.", confidence: 0.7 },
    ]);
    expect(s.chosen.model).toBe("b");
    expect(s.disagree).toBe(false);
  });
  it("refuses an empty list", () => {
    expect(() => selectTranscript([])).toThrow();
  });
});
