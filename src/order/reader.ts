// The language-model reader. IRIS 5 reads the signing; this step only reads IRIS 5's English readings of one clip,
// next to the menu, and writes the order back in plain menu words. Dirisha's own order code (parse.ts) then makes the
// ticket from that sentence, so an item, size or number that is not on the menu can never reach the kitchen.
// Nothing here sees the video, and nothing is stored or used for training.
import { MENU, isSized } from "./menu";
import { parseOrder, type ParsedOrder } from "./parse";

/**
 * Word swaps IRIS 5 makes on fingerspelled or look-alike menu signs, learned from the tuning orders and the
 * 92-phrase bank only (never from a held-out set). They are hints for the reader, not rules: it uses one only when
 * the reading makes no sense as an order without it.
 */
export const KNOWN_SWAPS: readonly [heard: string, maybe: string][] = [
  ["see", "two (the V handshape)"],
  ["for", "four, or one"],
  ["your, you're, the (before an item)", "a number that was lost"],
  ["another", "ten"],
  ["find", "nine"],
  ["school, by, of, stop, scholarships", "medium"],
  ["big", "large"],
  ["little", "small"],
  ["saturday, car, on, driving, driver, stop holding", "milkshake"],
  ["become, becomes, peace, movie, paper, school burger, new burger", "burger or cheeseburger"],
  ["cook, cookie, cheesecake", "coke"],
  ["fee, school fee, french fries", "fries"],
  ["vegetable, vegetarian, processed, veggies", "veggie wrap"],
  ["easy, there's", "salad (side salad)"],
  ["old, years old", "water"],
  ["leaves, filter, wrungets", "nuggets"],
  ["presents, paper cup of coffee, to go", "coffee"],
];

export interface ReaderResult {
  /** The order in plain menu words, as the reader wrote it. */
  readonly sentence: string;
  /** Words the reader could not place on the menu. */
  readonly unclear: readonly string[];
}

export function menuText(): string {
  return MENU.map((m) => `- ${m.name.replace(/ \(\d+\)$/, "")}${isSized(m) ? " (small, medium or large)" : ""}`).join("\n");
}

export function buildMessages(readings: readonly string[]): { role: "system" | "user"; content: string }[] {
  const system = [
    "You turn drive-thru orders into plain menu words. A Deaf driver signed one order in ASL. A sign-language recogniser (IRIS 5) read the same video several ways and wrote English for each reading. The readings often contain swapped words, because some menu signs look like other signs.",
    "Menu (the only items that exist):",
    menuText(),
    "Swaps the recogniser is known to make (heard -> may mean):",
    ...KNOWN_SWAPS.map(([h, m]) => `- ${h} -> ${m}`),
    "Rules:",
    "1. Use only items from the menu. Never add an item that no reading supports.",
    "2. Use the readings together: a word that appears in most readings wins; a swap from the list is used only when the reading makes no sense as an order without it.",
    "3. Numbers: write the number of each item as a digit. If no reading gives a number for an item that was signed as plural, leave the number out so the crew can ask. A single item with 'a' or 'an' is 1.",
    "4. Sizes: only write small, medium or large when a reading supports it, directly or through a known swap. Never guess a size.",
    "5. Leave out greetings, 'please', 'thank you' and modifiers such as 'no onions'.",
    "6. If something was clearly ordered but you cannot tell which menu item it is, put the word as heard in 'unclear' and do not guess.",
    'Answer with JSON only: {"order": "<the order in plain menu words, items separated by commas, e.g. 2 cheeseburgers, 1 large fries>", "unclear": ["<word as heard>"]}. Use "order": "" if nothing on the menu was ordered.',
  ].join("\n");
  const user = readings.map((r, i) => `Reading ${i + 1}: ${r}`).join("\n");
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

/** Reads the model's answer as untrusted text: only a short string and a short list of words are taken from it. */
export function readAnswer(raw: unknown): ReaderResult | null {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw.trim().replace(/^```(?:json)?|```$/g, "")); } catch { return null; } }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const sentence = typeof o.order === "string" ? o.order.slice(0, 300) : null;
  if (sentence === null) return null;
  const unclear = Array.isArray(o.unclear) ? o.unclear.filter((w): w is string => typeof w === "string").map((w) => w.slice(0, 40)).slice(0, 5) : [];
  return { sentence, unclear };
}

/** Dirisha's own order code makes the ticket from the reader's sentence. Unclear words become questions. */
export function ticketFrom(result: ReaderResult): ParsedOrder {
  const extra = result.unclear.map((w) => w.replace(/[^a-zA-Z ]/g, "").trim()).filter(Boolean);
  return parseOrder([result.sentence, ...extra].filter(Boolean).join(", "));
}

export const GROQ_MODEL = "openai/gpt-oss-120b";

/** Calls Groq's chat API (OpenAI-compatible). Temperature 0, JSON answer. Throws on an HTTP error. */
export async function readWithGroq(readings: readonly string[], key: string, model = GROQ_MODEL, signal?: AbortSignal): Promise<ReaderResult | null> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0, response_format: { type: "json_object" }, messages: buildMessages(readings), max_completion_tokens: 2000, ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: process.env.REASONING_EFFORT || "medium" } : {}) }),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) { const t = await res.text(); throw Object.assign(new Error(`groq ${res.status}: ${t.slice(0, 200)}`), { status: res.status, retryAfter: Number(res.headers.get("retry-after") ?? 0) }); }
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return readAnswer(body.choices?.[0]?.message?.content ?? null);
}

// ---------------------------------------------------------------------------------------------------------------
// Reader v2: the model must point at the words in IRIS 5's readings that each part of the order rests on, and
// Dirisha's own code checks every pointer before anything reaches the ticket. Like a waiter who says "you said
// 'two', I heard it in the second reading" and a manager who checks the note before it goes to the kitchen.
// ---------------------------------------------------------------------------------------------------------------

export interface ReaderItemV2 {
  readonly item: string;
  readonly quantity: number | null;
  readonly size: "small" | "medium" | "large" | null;
  readonly evidence: readonly string[];
}
export interface ReaderResultV2 { readonly items: readonly ReaderItemV2[]; readonly unclear: readonly string[] }

const NUMBER_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// Swaps that may stand in for a number or a size (from the tuning data, same list as KNOWN_SWAPS above).
const NUMBER_SWAPS: Record<string, number> = { see: 2, for: 4, another: 10, find: 9 };
const SIZE_SWAPS: Record<string, "small" | "medium" | "large"> = { school: "medium", by: "medium", of: "medium", stop: "medium", scholarship: "medium", scholarships: "medium", big: "large", little: "small" };

export function buildMessagesV2(readings: readonly string[]): { role: "system" | "user"; content: string }[] {
  const system = [
    "You turn drive-thru orders into menu items. A Deaf driver signed one order in ASL. A sign-language recogniser (IRIS 5) read the same video several ways and wrote English for each reading. The readings often contain swapped words, because some menu signs look like other signs, and the first sign (often the number) is sometimes lost.",
    "Menu (the only items that exist; use these names exactly):",
    menuText(),
    "Swaps the recogniser is known to make (heard -> may mean):",
    ...KNOWN_SWAPS.map(([h, m]) => `- ${h} -> ${m}`),
    "Rules:",
    "1. List each menu item the driver ordered. Never list an item no reading supports.",
    "2. For each item give 'evidence': the exact words, copied letter for letter from one reading, that the item rests on (for example \"becomes\" or \"cheeseburgers\"). Evidence that is not copied exactly is thrown away.",
    "3. quantity: a whole number only if a reading shows it (a digit, a number word, 'a' or 'an', or a known swap). If the item is plural and no reading shows how many, use null so the crew can ask.",
    "4. size: small, medium or large only if a reading shows it directly or through a known swap; otherwise null. Never guess a size.",
    "5. Ignore greetings, 'please', 'thank you' and changes such as 'no onions'.",
    "6. If something was clearly ordered but you cannot tell which menu item it is, put the words as heard in 'unclear' and do not guess.",
    'Answer with JSON only: {"items": [{"item": "<menu name>", "quantity": <number or null>, "size": "small" | "medium" | "large" | null, "evidence": ["<words copied from a reading>"]}], "unclear": ["<words as heard>"]}',
  ].join("\n");
  return [{ role: "system", content: system }, { role: "user", content: readings.map((r, i) => `Reading ${i + 1}: ${r}`).join("\n") }];
}

/** Takes only the expected shapes out of the model's untrusted answer. */
export function readAnswerV2(raw: unknown): ReaderResultV2 | null {
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw.trim().replace(/^```(?:json)?|```$/g, "")); } catch { return null; } }
  if (!v || typeof v !== "object" || !Array.isArray((v as { items?: unknown }).items)) return null;
  const o = v as { items: unknown[]; unclear?: unknown };
  const items: ReaderItemV2[] = [];
  for (const it of o.items.slice(0, 8)) {
    if (!it || typeof it !== "object") return null;
    const r = it as Record<string, unknown>;
    if (typeof r.item !== "string") return null;
    const q = typeof r.quantity === "number" && Number.isInteger(r.quantity) && r.quantity >= 1 && r.quantity <= 20 ? r.quantity : null;
    const s = r.size === "small" || r.size === "medium" || r.size === "large" ? r.size : null;
    const ev = Array.isArray(r.evidence) ? r.evidence.filter((e): e is string => typeof e === "string").map((e) => e.slice(0, 60)).slice(0, 4) : [];
    items.push({ item: r.item.slice(0, 40), quantity: q, size: s, evidence: ev });
  }
  const unclear = Array.isArray(o.unclear) ? o.unclear.filter((w): w is string => typeof w === "string").map((w) => w.slice(0, 40)).slice(0, 5) : [];
  return { items, unclear };
}

const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim()} `;

export type VerifiedV2 = { kind: "ticket"; order: ParsedOrder; dropped: string[] } | { kind: "fallback"; reason: string };

/**
 * Checks every part of the model's answer against IRIS 5's own words. An item with no real evidence means the
 * model may have made it up, so the whole answer is thrown away and the plain pick is used instead. A number or
 * size with no support in the readings is removed, which turns it into a question for the crew.
 */
export function verifyV2(result: ReaderResultV2, readings: readonly string[]): VerifiedV2 {
  const words = readings.map(norm);
  const allWords = new Set(words.join(" ").split(" ").filter(Boolean));
  const dropped: string[] = [];
  const parts: string[] = [];
  for (const it of result.items) {
    const name = it.item.toLowerCase().replace(/ \(\d+\)$/, "").trim();
    const menu = MENU.find((m) => m.name.toLowerCase().replace(/ \(\d+\)$/, "") === name || m.id === name || m.aliases.includes(name));
    if (!menu) return { kind: "fallback", reason: `not on the menu: ${it.item}` };
    const ev = it.evidence.map(norm).filter((e) => e.trim() && words.some((w) => w.includes(e)));
    if (ev.length === 0) return { kind: "fallback", reason: `no evidence for ${menu.name}` };
    let q = it.quantity;
    if (q !== null && q > 1) {
      const shown = [...allWords].some((w) => w === String(q) || NUMBER_WORDS[w] === q || NUMBER_SWAPS[w] === q);
      if (!shown) { dropped.push(`quantity ${q} for ${menu.name}`); q = null; }
    }
    let size = isSized(menu) ? it.size : null;
    if (size) {
      const shown = allWords.has(size) || [...allWords].some((w) => SIZE_SWAPS[w] === size);
      if (!shown) { dropped.push(`size ${size} for ${menu.name}`); size = null; }
    }
    const base = menu.aliases[0]!;
    const plural = base.endsWith("s") ? base : base.endsWith("y") ? `${base.slice(0, -1)}ies` : `${base}s`;
    parts.push(q === null ? `${size ? `${size} ` : ""}${plural}` : `${q} ${size ? `${size} ` : ""}${q > 1 ? plural : base}`);
  }
  const extra = result.unclear.map((w) => w.replace(/[^a-zA-Z ]/g, "").trim()).filter((w) => w && parseOrder(w).lines.length === 0);
  return { kind: "ticket", order: parseOrder([...parts, ...extra].join(", ")), dropped };
}

export async function readWithGroqV2(readings: readonly string[], key: string, model = GROQ_MODEL, signal?: AbortSignal): Promise<ReaderResultV2 | null> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature: 0, response_format: { type: "json_object" }, messages: buildMessagesV2(readings), max_completion_tokens: 2500, ...(model.startsWith("openai/gpt-oss") ? { reasoning_effort: process.env.REASONING_EFFORT || "medium" } : {}) }),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) { const t = await res.text(); throw Object.assign(new Error(`groq ${res.status}: ${t.slice(0, 200)}`), { status: res.status, retryAfter: Number(res.headers.get("retry-after") ?? 0) }); }
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return readAnswerV2(body.choices?.[0]?.message?.content ?? null);
}
