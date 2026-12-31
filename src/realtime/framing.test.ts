import { describe, expect, it } from "vitest";
import { lightHint } from "./framing";
describe("camera light check", () => {
  it("asks for light only when the picture is too dark or washed out", () => {
    expect(lightHint(20)).toMatch(/dark/);
    expect(lightHint(120)).toBeNull();
    expect(lightHint(250)).toMatch(/washed out/);
  });
});
