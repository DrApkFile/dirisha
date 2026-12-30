import { parseOrder, type ParsedOrder } from "./parse";

/** One recognition of the same signed clip, from one model. */
export interface Candidate {
  readonly model: string;
  readonly text: string;
  /** Sign-Speak's request-level score: relative, not a probability. Null when missing. */
  readonly confidence: number | null;
}

export interface Selection {
  readonly chosen: Candidate;
  readonly order: ParsedOrder;
  /** True when the candidates would make different tickets, so the read-back asks the driver to check. */
  readonly disagree: boolean;
}

const unknowns = (o: ParsedOrder) => o.questions.filter((q) => q.kind === "unknown_item" || q.kind === "ambiguous_item").length;
const ticketKey = (o: ParsedOrder) => o.lines.map((l) => `${l.itemId}|${l.quantity}|${l.size}`).sort().join(",") + "#" + o.questions.map((q) => q.kind).sort().join(",");

/**
 * Picks the recognition that explains the most of the order with the menu: fewest unknown or unclear
 * items first, then most ticket lines, then the higher confidence. Deterministic; no model decides.
 */
export function selectTranscript(candidates: readonly Candidate[]): Selection {
  if (candidates.length === 0) throw new Error("selectTranscript needs at least one candidate");
  const parsed = candidates.map((c) => ({ c, o: parseOrder(c.text) }));
  const ranked = [...parsed].sort((a, b) =>
    unknowns(a.o) - unknowns(b.o) ||
    b.o.lines.length - a.o.lines.length ||
    (b.c.confidence ?? -1) - (a.c.confidence ?? -1),
  );
  const best = ranked[0]!;
  const disagree = new Set(parsed.map((p) => ticketKey(p.o))).size > 1;
  return { chosen: best.c, order: best.o, disagree };
}
