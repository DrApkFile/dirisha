import { describe, expect, it } from "vitest";
import { parseOrder, readBack, splitClauses, formatCents, answerSize, answerItem, answerQuantity, askFor } from "./parse";

describe("parseOrder turns a signed order into a ticket", () => {
  it("reads quantities, sizes and items from a plain sentence", () => {
    const o = parseOrder("I want two cheeseburgers and a large fries.");
    expect(o.complete).toBe(true);
    expect(o.lines.map((l) => [l.itemId, l.quantity, l.size])).toEqual([
      ["cheeseburger", 2, null],
      ["fries", 1, "large"],
    ]);
    expect(o.total).toBe(2 * 699 + 349);
  });

  it("reads the terse word order a sign translation can produce", () => {
    const o = parseOrder("Burger two, coke medium, fries small");
    expect(o.lines.map((l) => [l.itemId, l.quantity, l.size])).toEqual([
      ["burger", 2, null],
      ["cola", 1, "medium"],
      ["fries", 1, "small"],
    ]);
  });

  it("counts 'a couple of' as two, not one", () => {
    expect(parseOrder("a couple of burgers").lines[0]?.quantity).toBe(2);
  });

  it("accepts digits and caps silly quantities", () => {
    expect(parseOrder("3 nuggets").lines[0]?.quantity).toBe(3);
    expect(parseOrder("500 nuggets").lines[0]?.quantity).toBe(1);
  });

  it("keeps 'no onions' on the item it belongs to", () => {
    const o = parseOrder("A burger with no onions and a small coke");
    expect(o.lines[0]).toMatchObject({ itemId: "burger", without: ["onion"] });
    expect(o.lines[1]).toMatchObject({ itemId: "cola", size: "small" });
  });

  it("attaches a trailing modifier clause to the line before it", () => {
    const o = parseOrder("cheeseburger, no pickles");
    expect(o.lines).toHaveLength(1);
    expect(o.lines[0]?.without).toEqual(["pickle"]);
  });

  it("ignores modifiers the item can't take", () => {
    expect(parseOrder("water with no onions").lines[0]?.without).toEqual([]);
  });

  it("does not mistake 'cheese burger' for a plain burger", () => {
    expect(parseOrder("one cheese burger").lines[0]?.itemId).toBe("cheeseburger");
  });

  it("does not mistake a chicken burger for a burger", () => {
    expect(parseOrder("chicken burger please").lines[0]?.itemId).toBe("chicken-sandwich");
  });
});

describe("parseOrder asks instead of guessing", () => {
  it("asks for a size when a sized item has none", () => {
    const o = parseOrder("a coke");
    expect(o.complete).toBe(false);
    expect(o.lines).toHaveLength(0);
    expect(o.questions).toEqual([{ kind: "needs_size", heard: "a coke", itemId: "cola", name: "Cola" }]);
  });

  it("flags items that are not on the menu", () => {
    const o = parseOrder("a burger and a pizza");
    expect(o.lines.map((l) => l.itemId)).toEqual(["burger"]);
    expect(o.questions[0]).toMatchObject({ kind: "unknown_item", heard: "a pizza" });
  });

  it("asks which one when one clause names two items", () => {
    const o = parseOrder("burger milkshake");
    expect(o.questions[0]).toMatchObject({ kind: "ambiguous_item" });
    expect(o.lines).toHaveLength(0);
  });

  it("asks about a near-miss word instead of dropping it ('a large cokey' for a cola)", () => {
    const o = parseOrder("Three nuggets and a large cokey.");
    expect(o.lines.map((l) => l.itemId)).toEqual(["nuggets"]);
    expect(o.questions[0]?.kind).toBe("ambiguous_item");
    expect(o.complete).toBe(false);
  });

  it("still treats a real modifier clause as a modifier", () => {
    expect(parseOrder("coffee large, no sugar").questions).toEqual([]);
  });

  it("returns nothing for a greeting", () => {
    const o = parseOrder("Hi, hello, thank you");
    expect(o.lines).toHaveLength(0);
    expect(o.questions).toHaveLength(0);
    expect(o.complete).toBe(false);
  });

  it("returns nothing for empty text", () => {
    expect(parseOrder("").lines).toHaveLength(0);
  });
});

describe("readBack is what the avatar signs back", () => {
  it("repeats the order and the total, then confirms", () => {
    expect(readBack(parseOrder("two burgers and a large fries"))).toBe(
      "You ordered 2 burgers and one large fries. Your total is $15.47. Is that right?",
    );
  });

  it("asks the open question instead of confirming", () => {
    expect(readBack(parseOrder("a burger and a coke"))).toBe(
      "You ordered one burger. Your total is $5.99. What size cola: small, medium or large?",
    );
  });

  it("says it caught nothing when nothing was ordered", () => {
    expect(readBack(parseOrder("hello"))).toMatch(/did not catch an order/);
  });
});

describe("helpers", () => {
  it("splits on commas, 'and' and full stops", () => {
    expect(splitClauses("Burger, fries and a coke. Thanks")).toEqual(["burger", "fries", "a coke", "thanks"]);
  });
  it("formats cents", () => {
    expect(formatCents(1547)).toBe("$15.47");
  });
});

describe("sizes said once for several items", () => {
  const key = (o: ReturnType<typeof parseOrder>) => o.lines.map((l) => `${l.itemId}|${l.quantity}|${l.size}`).sort();
  it("'all large' sizes every item still waiting for a size, and only those", () => {
    const o = parseOrder("Two burgers, two cokes and a medium fries, all large.");
    expect(key(o)).toEqual(["burger|2|null", "cola|2|large", "fries|1|medium"]);
    expect(o.complete).toBe(true);
  });
  it("'one small and one large' splits a sized item into two lines", () => {
    const o = parseOrder("Two milkshakes, one small and one large.");
    expect(key(o)).toEqual(["milkshake|1|large", "milkshake|1|small"]);
    expect(o.questions).toEqual([]);
  });
  it("a lone size with nothing waiting for one is still a question, never dropped", () => {
    const o = parseOrder("A burger, large.");
    expect(o.lines.map((l) => l.itemId)).toEqual(["burger"]);
    expect(o.complete).toBe(false);
    expect(o.questions.map((q) => q.kind)).toEqual(["unknown_item"]);
  });
  it("closing phrases are not items", () => {
    expect(parseOrder("That's all, just one water.").complete).toBe(true);
    expect(parseOrder("A burger. That's it, thanks.").questions).toEqual([]);
  });
});

describe("answering a question with a tap", () => {
  it("a tapped size turns the size question into a ticket line", () => {
    const o = parseOrder("A burger and two cokes.");
    expect(o.questions.map((q) => q.kind)).toEqual(["needs_size"]);
    const a = answerSize(o, 0, "large");
    expect(a.lines.map((l) => `${l.itemId}|${l.quantity}|${l.size}`)).toEqual(["burger|1|null", "cola|2|large"]);
    expect(a.complete).toBe(true);
  });
  it("a tapped suggestion for a sized item still asks for its size", () => {
    const o = parseOrder("A large milk.");
    const i = o.questions.findIndex((q) => q.kind === "ambiguous_item" || q.kind === "unknown_item");
    const a = answerItem(o, i, "Milkshake");
    expect(a.lines.map((l) => `${l.itemId}|${l.size}`)).toEqual(["milkshake|large"]);
  });
  it("a tap on something that isn't a question changes nothing", () => {
    const o = parseOrder("A burger.");
    expect(answerSize(o, 3, "small")).toBe(o);
  });
});

describe("near misses fixed before asking", () => {
  it("reads a sized milk as a milkshake", () => {
    const o = parseOrder("Three nuggets and a large milk.");
    expect(o.lines.map((l) => [l.itemId, l.quantity, l.size])).toEqual([["nuggets", 3, null], ["milkshake", 1, "large"]]);
    expect(o.complete).toBe(true);
  });
  it("keeps milk in a coffee as a modifier, not a milkshake", () => {
    const o = parseOrder("A large coffee with milk.");
    expect(o.lines.map((l) => [l.itemId, l.size])).toEqual([["coffee", "large"]]);
  });
  it("still asks about an unsized milk", () => {
    const o = parseOrder("A milk, please.");
    expect(o.complete).toBe(false);
  });
});

describe("asks how many when a plural item has no count", () => {
  it("asks instead of assuming one ('chicken nuggets')", () => {
    const o = parseOrder("Chicken nuggets and a water.");
    expect(o.lines.map((l) => l.itemId)).toEqual(["water"]);
    expect(o.questions).toEqual([{ kind: "needs_quantity", heard: "chicken nuggets", itemId: "nuggets", name: "Chicken nuggets (6)", size: null }]);
    expect(askFor(o.questions[0]!)).toBe("How many chicken nuggets?");
    expect(o.complete).toBe(false);
  });
  it("does not treat 'for' as four, and asks", () => {
    expect(parseOrder("For burgers, please.").questions[0]?.kind).toBe("needs_quantity");
  });
  it("leaves menu names that are plural alone ('large fries')", () => {
    expect(parseOrder("Large fries.").complete).toBe(true);
  });
  it("leaves counted and singular items alone", () => {
    expect(parseOrder("Two burgers and a coffee, small.").questions).toEqual([]);
    expect(parseOrder("A burger.").complete).toBe(true);
  });
  it("fills the line in when the driver taps a number", () => {
    const o = parseOrder("Cheeseburgers with no onions.");
    const done = answerQuantity(o, 0, 3);
    expect(done.lines.map((l) => [l.itemId, l.quantity, l.without])).toEqual([["cheeseburger", 3, ["onion"]]]);
    expect(done.complete).toBe(true);
  });
  it("then asks for a size when the item needs one", () => {
    const o = parseOrder("Cokes.");
    const next = answerQuantity(o, 0, 2);
    expect(next.questions[0]?.kind).toBe("needs_size");
    expect(answerSize(next, 0, "large").lines.map((l) => [l.itemId, l.quantity, l.size])).toEqual([["cola", 2, "large"]]);
  });
});

describe("a 'with' clause after an item is a modifier", () => {
  it("keeps 'a coffee, large, with milk' as one large coffee", () => {
    const o = parseOrder("A coffee, large, with milk.");
    expect(o.lines.map((l) => [l.itemId, l.size])).toEqual([["coffee", "large"]]);
    expect(o.complete).toBe(true);
  });
});

describe("a number IRIS 5 is known to mishear", () => {
  it("asks how many when 'several' stands in for the number", () => {
    const o = parseOrder("several water.");
    expect(o.questions[0]?.kind).toBe("needs_quantity");
  });
});

describe("numbered menu", () => {
  it("reads 'number 3' as the third menu item, keeping the count", async () => {
    const { parseOrder } = await import("./parse");
    const o = parseOrder("Two number threes, please.");
    expect(o.lines[0]).toMatchObject({ itemId: "chicken-sandwich", quantity: 2 });
  });
  it("reads #8 and a size", async () => {
    const { parseOrder } = await import("./parse");
    const o = parseOrder("A large #8.");
    expect(o.lines[0]).toMatchObject({ itemId: "cola", size: "large", quantity: 1 });
  });
});
