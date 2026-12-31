import { describe, expect, it } from "vitest";
import { matchSpelled } from "./spell";

describe("fingerspelling fallback", () => {
  it("matches IRIS 5's loose letters to the one close menu item", () => {
    expect(matchSpelled("Mykshake")?.itemId).toBe("milkshake");
    expect(matchSpelled("WAT EU")?.itemId).toBe("water");
    expect(matchSpelled("Coffe")?.itemId).toBe("coffee");
    expect(matchSpelled("WAP")?.itemId).toBe("veggie-wrap");
  });
  it("answers nothing rather than guess when no item is clearly closest", () => {
    expect(matchSpelled("I'm 42.")).toBeNull();
    expect(matchSpelled("Virginia, the EU.")).toBeNull();
  });
});
