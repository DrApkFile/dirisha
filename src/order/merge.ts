// Combines several IRIS 5 readings of one clip slot by slot (item, number, size), the way a waiter who
// heard an order three times would: an item counts when most readings heard it, a number or a size counts
// when a reading actually says it, and anything the readings disagree on becomes a question.
import { MENU, isSized, type Size } from "./menu";
import { parseOrder, type ParsedOrder, type TicketLine } from "./parse";

const NUMBERS = /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|another)\b/i;

interface Seen { readings: Set<number>; explicitQty: number[]; sizes: Size[]; askedQty: number; line?: TicketLine }

export type MergeMode = "vote" | "union" | "votePick";

export function mergeReadings(texts: readonly string[], mode: MergeMode = "vote"): ParsedOrder {
  const parsed = texts.map((t) => parseOrder(t));
  const seen = new Map<string, Seen>();
  let unknownReadings = 0;
  parsed.forEach((o, i) => {
    if (o.questions.some((q) => q.kind === "unknown_item" || q.kind === "ambiguous_item")) unknownReadings++;
    for (const l of o.lines) {
      const s = seen.get(l.itemId) ?? { readings: new Set(), explicitQty: [], sizes: [], askedQty: 0 };
      s.readings.add(i);
      if (NUMBERS.test(l.heard)) s.explicitQty.push(l.quantity);
      if (l.size) s.sizes.push(l.size);
      s.line ??= l;
      seen.set(l.itemId, s);
    }
    for (const q of o.questions) {
      if (q.kind !== "needs_quantity" && q.kind !== "needs_size") continue;
      const s = seen.get(q.itemId) ?? { readings: new Set(), explicitQty: [], sizes: [], askedQty: 0 };
      s.readings.add(i);
      if (q.kind === "needs_quantity") { s.askedQty++; if (q.size) s.sizes.push(q.size); }
      if (q.kind === "needs_size" && NUMBERS.test(q.heard)) { const m = parseOrder(q.heard.replace(/\b(small|medium|large)\b/gi, "") + " small"); const l = m.lines[0]; if (l) s.explicitQty.push(l.quantity); }
      seen.set(q.itemId, s);
    }
  });
  const need = mode === "union" ? 1 : Math.ceil(texts.length / 2);
  const parts: string[] = [];
  const questions: string[] = [];
  for (const [itemId, s] of seen) {
    if (s.readings.size < need) continue;
    const menu = MENU.find((m) => m.id === itemId)!;
    const mode1 = <T,>(xs: T[]): T | null => { if (!xs.length) return null; const c = new Map<T, number>(); xs.forEach((x) => c.set(x, (c.get(x) ?? 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]![0]; };
    const qty = mode1(s.explicitQty);
    const size = isSized(menu) ? mode1(s.sizes) : null;
    const base = menu.aliases[0]!;
    const plural = base.endsWith("s") ? base : base.endsWith("y") ? `${base.slice(0, -1)}ies` : `${base}s`;
    if (qty === null && s.askedQty > 0) parts.push(`${size ?? ""} ${plural}`.trim());
    else { const q = qty ?? 1; parts.push(`${q} ${size ?? ""} ${q > 1 ? plural : base}`.replace(/\s+/g, " ")); }
  }
  if (unknownReadings >= need) questions.push("zzqx");
  const merged = parseOrder([...parts, ...questions].join(", "));
  if (mode === "votePick" && merged.lines.length === 0 && merged.questions.length === 0) return parsed[0]!;
  return merged;
}
