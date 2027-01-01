import { describe, expect, it } from "vitest";
import { parseOrder } from "./parse";
import { withCaution } from "./caution";

describe("asking on a number look-alike", () => {
  it("asks how many when a word IRIS 5 returns for a number stands where the count should be", () => {
    const o = withCaution(parseOrder("See the side of the salad, please."), [], ["lookalike"]);
    expect(o.lines).toHaveLength(0);
    expect(o.questions[0]).toMatchObject({ kind: "needs_quantity", itemId: "salad" });
  });
  it("leaves a line alone when a number was signed", () => {
    const o = withCaution(parseOrder("Two side salads, please."), [], ["lookalike"]);
    expect(o.questions).toHaveLength(0);
    expect(o.lines[0]).toMatchObject({ itemId: "salad", quantity: 2 });
  });
  it("does nothing when no rule is on", () => {
    const plain = parseOrder("See the side of the salad, please.");
    expect(withCaution(plain, [], [])).toBe(plain);
  });
});

describe("asking no what", () => {
  it("asks which topping when the word after 'no' is not one the item has", async () => {
    const text = "Three burgers with no vegetables.";
    const o = withCaution(parseOrder(text), [], ["modifier"], text);
    expect(o.lines[0]).toMatchObject({ itemId: "burger", quantity: 3 });
    expect(o.questions[0]).toMatchObject({ kind: "needs_modifier", itemId: "burger", mode: "without" });
    const { answerModifier } = await import("./parse");
    const a = answerModifier(o, 0, "pickle");
    expect(a.complete).toBe(true);
    expect(a.lines[0]!.without).toEqual(["pickle"]);
  });
  it("leaves 'no thank you' and real toppings alone", () => {
    for (const text of ["A burger, no thank you.", "A burger with no onions."]) {
      expect(withCaution(parseOrder(text), [], ["modifier"], text).questions).toHaveLength(0);
    }
  });
});
