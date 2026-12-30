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
