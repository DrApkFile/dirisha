import { MENU, isSized, priceOf, type Size } from "./menu";
import type { ParsedOrder, Question, TicketLine } from "./parse";

/**
 * Slot-level repair after the read-back: the driver fixes one thing (a number, a size, a missing or extra
 * item) by tapping, instead of signing the whole order again. Each function changes exactly one slot.
 */
function rebuild(lines: readonly TicketLine[], questions: readonly Question[]): ParsedOrder {
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

function priced(line: TicketLine, quantity: number, size: Size | null): TicketLine {
  const item = MENU.find((m) => m.id === line.itemId)!;
  return { ...line, quantity, size, lineTotal: (priceOf(item, size) ?? 0) * quantity };
}

export function setQuantity(order: ParsedOrder, lineIndex: number, quantity: number): ParsedOrder {
  const line = order.lines[lineIndex];
  if (!line || quantity < 1 || quantity > 20) return order;
  return rebuild(order.lines.map((l, i) => (i === lineIndex ? priced(l, quantity, l.size) : l)), order.questions);
}

export function setSize(order: ParsedOrder, lineIndex: number, size: Size): ParsedOrder {
  const line = order.lines[lineIndex];
  const item = line && MENU.find((m) => m.id === line.itemId);
  if (!line || !item || !isSized(item)) return order;
  return rebuild(order.lines.map((l, i) => (i === lineIndex ? priced(l, l.quantity, size) : l)), order.questions);
}

export function removeLine(order: ParsedOrder, lineIndex: number): ParsedOrder {
  if (!order.lines[lineIndex]) return order;
  return rebuild(order.lines.filter((_, i) => i !== lineIndex), order.questions);
}

/** The driver taps a menu item that is missing. Sized items then ask for a size; the number starts at one. */
export function addItem(order: ParsedOrder, itemId: string): ParsedOrder {
  const item = MENU.find((m) => m.id === itemId);
  if (!item) return order;
  if (isSized(item)) return rebuild(order.lines, [...order.questions, { kind: "needs_size", heard: item.name.toLowerCase(), itemId: item.id, name: item.name }]);
  const line: TicketLine = { itemId: item.id, name: item.name, quantity: 1, size: null, without: [], extra: [], lineTotal: priceOf(item, null) ?? 0, heard: "added by tap" };
  return rebuild([...order.lines, line], order.questions);
}

/** Drops a question the driver says doesn't apply (for example a misheard word that was never an item). */
export function dismissQuestion(order: ParsedOrder, questionIndex: number): ParsedOrder {
  if (!order.questions[questionIndex]) return order;
  return rebuild(order.lines, order.questions.filter((_, i) => i !== questionIndex));
}
