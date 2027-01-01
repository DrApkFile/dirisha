import { MENU, type MenuItem, type Size, isSized, priceOf } from "./menu";

/** One line of a ticket the parser is sure about. */
export interface TicketLine {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: number;
  readonly size: Size | null;
  readonly without: readonly string[];
  readonly extra: readonly string[];
  /** Cents for the whole line. */
  readonly lineTotal: number;
  /** The words of the signer's sentence this line came from. */
  readonly heard: string;
}

/** Something the parser will not guess about. The crew or the avatar must ask. */
export type Question =
  | { readonly kind: "unknown_item"; readonly heard: string }
  | { readonly kind: "needs_size"; readonly heard: string; readonly itemId: string; readonly name: string }
  | { readonly kind: "ambiguous_item"; readonly heard: string; readonly options: readonly string[] }
  /** A plural item with no count ("chicken nuggets", "cones"): IRIS 5 often drops the number, so ask. */
  | { readonly kind: "needs_quantity"; readonly heard: string; readonly itemId: string; readonly name: string; readonly size: Size | null }
  /** "no vegetables" on a burger: the word after "no" or "extra" is not something this item has, so ask which. */
  | { readonly kind: "needs_modifier"; readonly heard: string; readonly itemId: string; readonly name: string; readonly mode: "without" | "extra"; readonly options: readonly string[] };

export interface ParsedOrder {
  readonly lines: readonly TicketLine[];
  readonly questions: readonly Question[];
  /** Cents. Only counts the lines the parser is sure about. */
  readonly total: number;
  /** True when every part of the sentence became a ticket line. */
  readonly complete: boolean;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  a: 1, an: 1, one: 1, single: 1, two: 2, couple: 2, pair: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12,
};

const SIZE_WORDS: Readonly<Record<string, Size>> = {
  small: "small", little: "small", regular: "medium", medium: "medium", large: "large", big: "large",
};

/** Filler a translation of signing often carries; dropped before matching. */
const FILLER = new Set([
  "i", "me", "my", "we", "us", "want", "wants", "would", "like", "please", "can", "could", "get", "give",
  "have", "order", "ordering", "for", "the", "of", "some", "also", "too", "plus", "then", "and", "with",
  "thank", "thanks", "you", "hi", "hello", "hey", "yes", "ok", "okay", "will", "take", "need", "it", "that",
  "is", "all", "be", "to", "just", "um", "so", "let", "lets", "let's", "im", "i'm", "id", "i'd", "order:",
  "thats", "ill", "its", "done", "nothing", "else", "both", "each", "them", "those", "these", "one's",
]);

/** Words that, with a size and maybe a number, only say what size an earlier item is ("all large", "one small"). */
const SIZE_ONLY_EXTRA = new Set(["all", "both", "each", "of", "them", "those", "these", "and", "make", "it", "they", "are", "please"]);

const MAX_QUANTITY = 20;

const MODIFIER_WORDS = new Set(["no", "without", "hold", "extra", "more", "double"]);
const ALL_MODIFIABLE = new Set(MENU.flatMap((m) => m.modifiable ?? []));

/** Menu numbers, as on a numbered drive-thru board: "number 3" or "#3" means the third item. */
const MENU_NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
function menuNumbers(text: string): string {
  return text.replace(/(?:\bnumber\s+|#\s*)(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(s?)\b/g, (all, n: string, plural: string) => {
    const k = /^\d+$/.test(n) ? Number(n) : MENU_NUMBER_WORDS[n]!;
    const item = MENU[k - 1];
    return item ? `${item.aliases.at(-1) ?? item.aliases[0]}${plural}` : all;
  });
}

export function normalize(text: string): string {
  const lower = text.toLowerCase().replace(/[’']/g, "");
  return menuNumbers(lower)
    .replace(/[^a-z0-9\s,;.!?-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits an order sentence into one clause per item. */
export function splitClauses(text: string): string[] {
  return normalize(text)
    .split(/\s*(?:[,;.!?]|\band\b|\bplus\b|\balso\b|\bthen\b|\bwith a\b|\band a\b)\s*/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

function singular(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (word.endsWith("es") && /(ch|sh|x|s)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) return word.slice(0, -1);
  return word;
}

interface AliasHit {
  readonly item: MenuItem;
  readonly start: number;
  readonly length: number;
}

/** Every menu item whose alias appears in the words, longest alias first per item. */
function findItems(words: readonly string[]): AliasHit[] {
  const singularWords = words.map(singular);
  const hits: AliasHit[] = [];
  for (const item of MENU) {
    let best: AliasHit | null = null;
    for (const alias of item.aliases) {
      const aliasWords = alias.split(" ").map(singular);
      for (let i = 0; i + aliasWords.length <= singularWords.length; i++) {
        if (aliasWords.every((w, j) => singularWords[i + j] === w)) {
          if (best === null || aliasWords.length > best.length) best = { item, start: i, length: aliasWords.length };
        }
      }
    }
    if (best) hits.push(best);
  }
  // A hit inside a longer hit of another item ("cheese" inside "cheeseburger" style overlaps) is dropped.
  return hits.filter(
    (h) => !hits.some((o) => o !== h && o.length > h.length && o.start <= h.start && h.start + h.length <= o.start + o.length),
  );
}

/** A count word beats an article: "a couple of burgers" is 2, "a burger" is 1. */
/**
 * Menu items a misheard word may have meant: "milk" -> Milkshake, "cokes" -> Cola. Only offered as a
 * question to the driver, never put on the ticket.
 */
function nearestItems(words: readonly string[]): string[] {
  const found = new Set<string>();
  for (const raw of words) {
    const w = singular(raw);
    if (w.length < 3 || FILLER.has(w) || w in SIZE_WORDS || w in NUMBER_WORDS) continue;
    for (const item of MENU) {
      for (const alias of item.aliases) {
        for (const part of alias.split(" ").map(singular)) {
          if (part.length < 4) continue;
          if (part.startsWith(w) || w.startsWith(part) || editDistance(w, part) <= 1) found.add(item.name);
        }
      }
    }
  }
  return [...found].slice(0, 3);
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

function readQuantity(words: readonly string[]): number {
  for (const w of words) {
    if (/^\d+$/.test(w)) {
      const n = Number(w);
      if (n >= 1 && n <= MAX_QUANTITY) return n;
    }
    if (w === "a" || w === "an") continue;
    const n = NUMBER_WORDS[w];
    if (n !== undefined) return n;
  }
  return 1;
}

function readSize(words: readonly string[]): Size | null {
  for (const w of words) {
    const s = SIZE_WORDS[w];
    if (s) return s;
  }
  return null;
}

function readModifiers(words: readonly string[], item: MenuItem): { without: string[]; extra: string[] } {
  const without: string[] = [];
  const extra: string[] = [];
  const allowed = new Set(item.modifiable ?? []);
  for (let i = 0; i < words.length - 1; i++) {
    const target = singular(words[i + 1] ?? "");
    if (!allowed.has(target)) continue;
    if (words[i] === "no" || words[i] === "without" || words[i] === "hold") without.push(target);
    if (words[i] === "extra" || words[i] === "more" || words[i] === "double") extra.push(target);
  }
  return { without, extra };
}

/**
 * The one near miss IRIS 5 makes often enough to fix before asking: a sized "milk" is a milkshake
 * ("a large milk"). The menu sells no plain milk, and "coffee with milk" keeps its milk because of "with".
 * Found on the tuning set only (eval/dev-orders.json); the frozen test set was not looked at.
 * Every ticket is still signed back to the driver before the kitchen sees it.
 */
export function nearMisses(words: readonly string[]): string[] {
  const sized = words.some((w) => w in SIZE_WORDS);
  return words.map((w, i) => {
    const prev = words[i - 1];
    if (sized && (w === "milk" || w === "milks") && prev !== "with" && prev !== "and") return w === "milk" ? "milkshake" : "milkshakes";
    return w;
  });
}

/**
 * True when the item word is plural but nothing says how many: "chicken nuggets", "for burgers".
 * Names that are plural on the menu itself ("fries", "chips") don't count as plural.
 */
function missingCount(words: readonly string[], hit: AliasHit): boolean {
  // "several" stands for a number IRIS 5 is known to mishear (src/order/confusions.ts): always ask.
  if (words.includes("several")) return true;
  const hasCount = words.some((w) => /^\d+$/.test(w) || w in NUMBER_WORDS || w === "some");
  if (hasCount) return false;
  const last = words[hit.start + hit.length - 1] ?? "";
  if (hit.item.aliases.some((a) => a.split(" ").at(-1) === last)) return false;
  return singular(last) !== last;
}

/** Turns one clause into a ticket line, or a question when it can't be sure. */
export function parseClause(clause: string): TicketLine | Question | null {
  const words = nearMisses(clause.split(" ").filter((w) => w.length > 0));
  const meaningful = words.filter((w) => !FILLER.has(w));
  if (meaningful.length === 0) return null;

  const hits = findItems(words);
  if (hits.length === 0) {
    // Only modifiers or sizes left ("no onions") with no item: not an order line on its own.
    // A clause with no item is only a modifier ("no onions") if it says so with "no", "extra" and the like.
    // "a large milk" has no such word: that's an item we don't know, and the driver gets asked.
    const saysModifier = meaningful.some((w) => MODIFIER_WORDS.has(w)) || (words[0] === "with" && meaningful.length > 0);
    const onlyNoise = saysModifier && meaningful.every(
      (w) => w in SIZE_WORDS || w in NUMBER_WORDS || MODIFIER_WORDS.has(w) || ALL_MODIFIABLE.has(singular(w)),
    );
    if (onlyNoise) return null;
    const near = nearestItems(meaningful);
    return near.length > 0 ? { kind: "ambiguous_item", heard: clause, options: near } : { kind: "unknown_item", heard: clause };
  }
  if (hits.length > 1) {
    return { kind: "ambiguous_item", heard: clause, options: hits.map((h) => h.item.name) };
  }
  const hit = hits[0]!;
  const item = hit.item;
  const quantity = readQuantity(words);
  const size = isSized(item) ? readSize(words) : null;
  if (missingCount(words, hit)) {
    return { kind: "needs_quantity", heard: clause, itemId: item.id, name: item.name, size };
  }
  if (isSized(item) && size === null) {
    return { kind: "needs_size", heard: clause, itemId: item.id, name: item.name };
  }
  const unit = priceOf(item, size);
  if (unit === null) return { kind: "needs_size", heard: clause, itemId: item.id, name: item.name };
  const { without, extra } = readModifiers(words, item);
  return { itemId: item.id, name: item.name, quantity, size, without, extra, lineTotal: unit * quantity, heard: clause };
}

function isQuestion(x: TicketLine | Question): x is Question {
  return "kind" in x;
}

/** "all large" -> { size: large, quantity: null, all: true }; "one small" -> { size: small, quantity: 1 }. Else null. */
function readSizeOnly(clause: string): { size: Size; quantity: number | null; all: boolean } | null {
  const words = clause.split(" ").filter((w) => w.length > 0);
  if (words.length === 0 || words.length > 5) return null;
  let size: Size | null = null;
  let quantity: number | null = null;
  let all = false;
  for (const w of words) {
    if (w in SIZE_WORDS) { if (size !== null) return null; size = SIZE_WORDS[w]!; continue; }
    if (/^\d+$/.test(w) || (w in NUMBER_WORDS && w !== "a" && w !== "an")) { quantity = /^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w]!; continue; }
    if (w === "a" || w === "an") { quantity = quantity ?? 1; continue; }
    if (w === "all" || w === "both" || w === "each") { all = true; continue; }
    if (SIZE_ONLY_EXTRA.has(w) || FILLER.has(w)) continue;
    return null;
  }
  return size === null ? null : { size, quantity, all };
}

function lineFor(item: MenuItem, quantity: number, size: Size | null, heard: string): TicketLine {
  return { itemId: item.id, name: item.name, quantity, size, without: [], extra: [], lineTotal: (priceOf(item, size) ?? 0) * quantity, heard };
}

/**
 * The only path from recognized signing to a kitchen ticket. Deterministic: the
 * model translates, this code decides. Anything it is not sure about becomes a
 * question, never a guess.
 */
export function parseOrder(text: string): ParsedOrder {
  const lines: TicketLine[] = [];
  const questions: Question[] = [];
  const resolvedSplit = new Set<Question>();
  for (const clause of splitClauses(text)) {
    const sizeOnly = readSizeOnly(clause);
    const pending = questions.filter((q): q is Extract<Question, { kind: "needs_size" }> => q.kind === "needs_size");
    if (sizeOnly && pending.length > 0) {
      if (sizeOnly.all || sizeOnly.quantity === null) {
        // "two burgers, two cokes, all large": every item still waiting for a size takes this one.
        for (const q of pending) {
          const item = MENU.find((m) => m.id === q.itemId)!;
          lines.push(lineFor(item, readQuantity(q.heard.split(" ")), sizeOnly.size, `${q.heard}, ${clause}`));
          questions.splice(questions.indexOf(q), 1);
        }
      } else {
        // "two milkshakes, one small and one large": each part becomes its own line of the last waiting item.
        const q = pending.at(-1)!;
        const item = MENU.find((m) => m.id === q.itemId)!;
        lines.push(lineFor(item, sizeOnly.quantity, sizeOnly.size, `${q.heard}, ${clause}`));
        resolvedSplit.add(q);
      }
      continue;
    }
    const result = parseClause(clause);
    if (result === null) {
      // "no onions" after "a burger": attach to the previous line if that item allows it.
      const last = lines.at(-1);
      if (last) {
        const item = MENU.find((m) => m.id === last.itemId)!;
        const mods = readModifiers(clause.split(" "), item);
        if (mods.without.length || mods.extra.length) {
          lines[lines.length - 1] = {
            ...last,
            without: [...last.without, ...mods.without],
            extra: [...last.extra, ...mods.extra],
            heard: `${last.heard}, ${clause}`,
          };
        }
      }
      continue;
    }
    if (isQuestion(result)) questions.push(result);
    else lines.push(result);
  }
  for (const q of resolvedSplit) {
    const i = questions.indexOf(q);
    if (i >= 0) questions.splice(i, 1);
  }
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

export function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** The sentence the avatar signs back to the driver. Plain English for the generation model. */
export function readBack(order: ParsedOrder): string {
  if (order.lines.length === 0 && order.questions.length === 0) {
    return "Sorry, I did not catch an order. Please sign it again.";
  }
  const parts = order.lines.map((l) => {
    const size = l.size ? `${l.size} ` : "";
    const item = l.name.toLowerCase().replace(/ \(\d+\)$/, "");
    const name = l.quantity > 1 ? `${l.quantity} ${size}${plural(item)}` : `one ${size}${item}`;
    const mods = [...l.without.map((w) => `no ${w}`), ...l.extra.map((e) => `extra ${e}`)];
    return mods.length ? `${name} with ${mods.join(" and ")}` : name;
  });
  const asks = order.questions.map(askFor);
  const said = parts.length ? `You ordered ${joinList(parts)}. Your total is ${formatCents(order.total)}.` : "";
  return [said, ...asks, order.complete ? "Is that right?" : ""].filter(Boolean).join(" ");
}

export function askFor(q: Question): string {
  switch (q.kind) {
    case "needs_size":
      return `What size ${q.name.toLowerCase()}: small, medium or large?`;
    case "ambiguous_item":
      return `Did you mean ${joinList(q.options.map((o) => o.toLowerCase()), "or")}?`;
    case "unknown_item":
      return "Sorry, one part of your order is not on our menu. Please sign it again or point at the menu.";
    case "needs_quantity":
      return `How many ${plural(q.name.replace(/ \(\d+\)$/, "").toLowerCase())}?`;
    case "needs_modifier":
      return `${q.mode === "without" ? "No" : "Extra"} what on the ${q.name.replace(/ \(\d+\)$/, "").toLowerCase()}?`;
  }
}

function plural(name: string): string {
  if (/\(\d+\)$/.test(name)) return name;
  if (name.endsWith("s")) return name;
  if (name.endsWith("ch") || name.endsWith("sh")) return `${name}es`;
  return `${name}s`;
}

function joinList(items: readonly string[], last = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`;
}

/**
 * The driver (or crew) answered a size question by tapping a size. The question becomes a ticket
 * line with that size; nothing else in the order changes.
 */
export function answerSize(order: ParsedOrder, questionIndex: number, size: Size): ParsedOrder {
  const q = order.questions[questionIndex];
  if (!q || q.kind !== "needs_size") return order;
  const item = MENU.find((m) => m.id === q.itemId);
  if (!item) return order;
  const words = q.heard.split(" ");
  const line: TicketLine = { ...lineFor(item, readQuantity(words), size, q.heard), ...readModifiers(words, item) };
  const lines = [...order.lines, line];
  const questions = order.questions.filter((_, i) => i !== questionIndex);
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

/** The driver tapped a suggested item ("Did you mean milkshake?"). Sized items then ask for a size. */
export function answerItem(order: ParsedOrder, questionIndex: number, itemName: string): ParsedOrder {
  const q = order.questions[questionIndex];
  const item = MENU.find((m) => m.name === itemName);
  if (!q || (q.kind !== "ambiguous_item" && q.kind !== "unknown_item") || !item) return order;
  const words = q.heard.split(" ");
  const quantity = readQuantity(words);
  const size = isSized(item) ? readSize(words) : null;
  const rest = order.questions.filter((_, i) => i !== questionIndex);
  let lines = order.lines;
  let questions: Question[] = rest;
  if (isSized(item) && size === null) questions = [...rest, { kind: "needs_size", heard: q.heard, itemId: item.id, name: item.name }];
  else {
    const unit = priceOf(item, size) ?? 0;
    lines = [...order.lines, { itemId: item.id, name: item.name, quantity, size, without: [], extra: [], lineTotal: unit * quantity, heard: q.heard }];
  }
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

/** The driver tapped how many of a plural item they want. Sized items with no size then ask for one. */
export function answerQuantity(order: ParsedOrder, questionIndex: number, quantity: number): ParsedOrder {
  const q = order.questions[questionIndex];
  if (!q || q.kind !== "needs_quantity" || quantity < 1 || quantity > MAX_QUANTITY) return order;
  const item = MENU.find((m) => m.id === q.itemId);
  if (!item) return order;
  const rest = order.questions.filter((_, i) => i !== questionIndex);
  let lines = order.lines;
  let questions: Question[] = rest;
  const heard = `${quantity} ${q.heard}`;
  if (isSized(item) && q.size === null) questions = [...rest, { kind: "needs_size", heard, itemId: item.id, name: item.name }];
  else lines = [...order.lines, { ...lineFor(item, quantity, q.size, q.heard), ...readModifiers(q.heard.split(" "), item) }];
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}

const NEGATE = new Set(["no", "without", "hold"]);
const ADD = new Set(["extra", "more", "double"]);
/** Words that can follow "no" without naming a topping ("no thank you", "no problem"). */
const NOT_A_TOPPING = new Set(["thank", "thanks", "problem", "worries", "worry", "one", "more", "i", "you", "it", "that", "please", "way", "sir", "maam", "need", "rush", "hurry"]);

/**
 * Finds "no X" / "extra X" where X is not something that item has ("no vegetables" on a burger), so the
 * ticket would silently drop what the driver asked for. Returns one entry per such phrase, tied to the
 * item of its own clause, or of the clause before it for a clause that is only "no X".
 */
export function unclearModifiers(text: string): { itemId: string; heard: string; mode: "without" | "extra" }[] {
  const out: { itemId: string; heard: string; mode: "without" | "extra" }[] = [];
  let lastItem: MenuItem | null = null;
  for (const clause of splitClauses(text)) {
    const words = nearMisses(clause.split(" ").filter((w) => w.length > 0));
    const hits = findItems(words);
    const item = hits.length === 1 ? hits[0]!.item : hits.length === 0 ? lastItem : null;
    if (hits.length === 1) lastItem = hits[0]!.item;
    if (!item) continue;
    const allowed = new Set(item.modifiable ?? []);
    const itemWords = new Set(item.aliases.flatMap((a) => a.split(" ")));
    for (let i = 0; i < words.length - 1; i++) {
      const mode = NEGATE.has(words[i]!) ? "without" : ADD.has(words[i]!) ? "extra" : null;
      if (!mode) continue;
      const next = words[i + 1]!;
      const target = singular(next);
      if (allowed.has(target) || NOT_A_TOPPING.has(next) || next in SIZE_WORDS || itemWords.has(target) || /^\d+$/.test(next) || next in NUMBER_WORDS) continue;
      if (findItems(words.slice(i + 1)).some((h) => h.start === 0)) continue; // "no, a burger": a new item, not a topping
      if ((item.modifiable ?? []).length === 0) continue;
      out.push({ itemId: item.id, heard: `${words[i]} ${next}`, mode });
    }
  }
  return out;
}

/** The driver tapped which topping "no ..." meant; it goes on the first line of that item. Null means nothing. */
export function answerModifier(order: ParsedOrder, questionIndex: number, modifier: string | null): ParsedOrder {
  const q = order.questions[questionIndex];
  if (!q || q.kind !== "needs_modifier") return order;
  const questions = order.questions.filter((_, i) => i !== questionIndex);
  const lines = order.lines.map((l) => ({ ...l }));
  const i = lines.findIndex((l) => l.itemId === q.itemId);
  if (modifier && i >= 0) {
    const l = lines[i]!;
    lines[i] = q.mode === "without" ? { ...l, without: [...l.without, modifier] } : { ...l, extra: [...l.extra, modifier] };
  }
  const total = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, questions, total, complete: questions.length === 0 && lines.length > 0 };
}
