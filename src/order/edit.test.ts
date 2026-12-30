import { describe, expect, it } from "vitest";
import { parseOrder, answerSize } from "./parse";
import { addItem, dismissQuestion, removeLine, setQuantity, setSize } from "./edit";

const view = (o: ReturnType<typeof parseOrder>) => o.lines.map((l) => [l.itemId, l.quantity, l.size]);

describe("fixing one slot after the read-back", () => {
  it("changes a wrong number without touching the rest", () => {
    const o = setQuantity(parseOrder("Five burgers and four large cokes."), 0, 4);
    expect(view(o)).toEqual([["burger", 4, null], ["cola", 4, "large"]]);
    expect(o.total).toBe(4 * 599 + 4 * 229);
  });
  it("changes a size", () => {
    expect(view(setSize(parseOrder("A small coffee."), 0, "medium"))).toEqual([["coffee", 1, "medium"]]);
  });
  it("won't give a size to an item without sizes", () => {
    const o = parseOrder("A burger.");
    expect(setSize(o, 0, "large")).toBe(o);
  });
  it("removes an extra line", () => {
    expect(view(removeLine(parseOrder("A burger and a water."), 1))).toEqual([["burger", 1, null]]);
  });
  it("adds a missing item, asking the size when it has one", () => {
    const o = addItem(parseOrder("A burger."), "cola");
    expect(o.complete).toBe(false);
    expect(view(answerSize(o, 0, "small"))).toEqual([["burger", 1, null], ["cola", 1, "small"]]);
    expect(view(addItem(parseOrder("A burger."), "water"))).toEqual([["burger", 1, null], ["water", 1, null]]);
  });
  it("drops a question that doesn't apply", () => {
    const o = parseOrder("A burger and a pizza.");
    expect(dismissQuestion(o, 0).complete).toBe(true);
  });
  it("ignores impossible numbers", () => {
    const o = parseOrder("A burger.");
    expect(setQuantity(o, 0, 0)).toBe(o);
    expect(setQuantity(o, 0, 21)).toBe(o);
  });
});
