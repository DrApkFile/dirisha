// When to ask instead of trusting the picked reading. IRIS 5 reads each clip three ways; the picker keeps the
// clearest ticket. But when the other readings disagree with it about one slot (how many, or which item), the
// picked ticket can be wrong with nothing on screen to say so. These rules turn that slot into a question.
// No model decides: each rule compares tickets made by Dirisha's own parser.
import { MENU } from "./menu";
import { parseOrder, unclearModifiers, type ParsedOrder, type Question, type TicketLine } from "./parse";

export type CautionRule = "count" | "countAlone" | "item" | "lookalike" | "modifier";

/** Words IRIS 5 returns in place of a signed number (SEE for TWO and the like), seen in practice orders. */
const NUMBER_LOOKALIKES = new Set(["see", "sea", "c", "your", "you're", "for", "to", "too"]);
const NUMBER_WORDS = new Set(["a", "an", "one", "single", "two", "couple", "pair", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "dozen"]);

/** Item ids a ticket names anywhere: lines, or questions that already name one item. */
function namedItems(o: ParsedOrder): Set<string> {
  const ids = new Set(o.lines.map((l) => l.itemId));
  for (const q of o.questions) if (q.kind === "needs_size" || q.kind === "needs_quantity") ids.add(q.itemId);
  return ids;
}

function countFor(o: ParsedOrder, itemId: string): number | "ask" | null {
  const l = o.lines.find((x) => x.itemId === itemId);
  if (l) return l.quantity;
  if (o.questions.some((q) => q.kind === "needs_quantity" && q.itemId === itemId)) return "ask";
  return null;
}

function askCount(l: TicketLine): Question {
  return { kind: "needs_quantity", heard: l.heard, itemId: l.itemId, name: l.name, size: l.size };
}

function rebuild(lines: TicketLine[], questions: Question[]): ParsedOrder {
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

/**
 * Takes the picked ticket and the texts of every reading, and returns the ticket with a question on each slot
 * the rules doubt. A slot already asked about is left alone.
 */
export function withCaution(picked: ParsedOrder, readings: readonly string[], rules: readonly CautionRule[], pickedText?: string): ParsedOrder {
  if (rules.length === 0) return picked;
  const others = readings.map((t) => parseOrder(t));
  const lines: TicketLine[] = [];
  const questions: Question[] = [...picked.questions];
  const pickedItems = namedItems(picked);
  for (const l of picked.lines) {
    let doubt: Question | null = null;
    if (rules.includes("count")) {
      const counts = others.map((o) => countFor(o, l.itemId)).filter((c) => c !== null);
      if (counts.some((c) => c !== l.quantity)) doubt = askCount(l);
    }
    if (!doubt && rules.includes("countAlone")) {
      // Ask only when no other reading backs the picked count, and at least one names the item another way.
      const counts = others.map((o) => countFor(o, l.itemId)).filter((c) => c !== null);
      const backed = counts.filter((c) => c === l.quantity).length;
      if (backed <= 1 && counts.some((c) => c !== l.quantity)) doubt = askCount(l);
    }
    if (!doubt && rules.includes("lookalike")) {
      const words = l.heard.toLowerCase().split(/\s+/);
      const saidCount = words.some((w) => NUMBER_WORDS.has(w) || /^\d+$/.test(w));
      if (!saidCount && words.some((w) => NUMBER_LOOKALIKES.has(w))) doubt = askCount(l);
    }
    if (!doubt && rules.includes("item")) {
      // Another reading names a different item where this one names this item, and never names this one.
      const rivals = new Set<string>();
      for (const o of others) {
        const ids = namedItems(o);
        if (ids.has(l.itemId)) continue;
        for (const id of ids) if (!pickedItems.has(id)) rivals.add(id);
      }
      if (rivals.size > 0) {
        const names = [l.name, ...[...rivals].map((id) => MENU.find((m) => m.id === id)!.name)];
        doubt = { kind: "ambiguous_item", heard: l.heard, options: names };
      }
    }
    if (doubt) questions.push(doubt); else lines.push(l);
  }
  if (rules.includes("modifier") && pickedText) {
    // "no vegetables" on a burger: ask which topping, rather than drop it. Only for items still on the ticket.
    for (const u of unclearModifiers(pickedText)) {
      const item = MENU.find((m) => m.id === u.itemId)!;
      if (!lines.some((l) => l.itemId === u.itemId)) continue;
      questions.push({ kind: "needs_modifier", heard: u.heard, itemId: u.itemId, name: item.name, mode: u.mode, options: item.modifiable ?? [] });
    }
  }
  return rebuild(lines, questions);
}

/** The rules the live site applies (decision 28: Kene switched the look-alike rule on, Jan 1). */
export const LIVE_RULES: readonly CautionRule[] = ["lookalike", "modifier"];
