import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseOrder } from "./parse";

// Ceiling check: if Iris 5 read every order back word for word, the parser must get every ticket right.
const orders = JSON.parse(readFileSync(new URL("../../eval/orders.json", import.meta.url), "utf8")) as {
  id: string; text: string; lines: [string, number, string | null][]; questions: string[];
}[];

describe("every evaluation order parses to its expected ticket when read back exactly", () => {
  for (const o of orders) {
    it(`${o.id}: ${o.text}`, () => {
      const p = parseOrder(o.text);
      expect(p.lines.map((l) => [l.itemId, l.quantity, l.size]).sort()).toEqual([...o.lines].sort());
      expect(p.questions.map((q) => q.kind).sort()).toEqual([...o.questions].sort());
    });
  }
});
