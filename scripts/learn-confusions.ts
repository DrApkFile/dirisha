// Learns IRIS 5's repeatable word mix-ups (for example SEE for TWO: both signs use the V handshape) from
// tuning data only: the vocabulary bank and the 40 tuning orders. Never reads the test or held-out sets.
// Writes src/order/confusions.json, which src/order/confusions.ts applies before parsing.
// Usage: npx tsx scripts/learn-confusions.ts
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { MENU } from "../src/order/menu";

const ALL_TUNING: [string, string[]][] = [
  ["eval/bank-orders.json", ["eval/runs/bank2-grid.jsonl", "eval/runs/bank1-grid.jsonl", "eval/runs/bank2-capture.jsonl", "eval/runs/bank1-capture.jsonl"]],
  ["eval/dev-orders.json", ["eval/runs/dev-grid-a.jsonl", "eval/runs/dev-grid-b.jsonl", "eval/runs/dev-capture.jsonl"]],
];
// LEARN_FROM=bank learns from the vocabulary bank only, so the 40 tuning orders can pick the thresholds.
const TUNING = process.env.LEARN_FROM === "bank" ? ALL_TUNING.filter(([o]) => o.includes("bank")) : ALL_TUNING;
const DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const tokens = (s: string) =>
  s.toLowerCase().replace(/[’']/g, "").replace(/\b(\d+)\b/g, (d) => DIGITS[Number(d)] ?? d).replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);

const sing = (w: string) => (w.endsWith("ies") && w.length > 4 ? w.slice(0, -3) + "y" : w.endsWith("s") && !w.endsWith("ss") && w.length > 3 ? w.slice(0, -1) : w);
const VOCAB = new Set<string>([
  ...DIGITS.slice(1), "a", "an", "small", "medium", "large", "big", "little", "regular", "no", "without", "extra",
  ...MENU.flatMap((m) => m.aliases.flatMap((a) => a.split(" ").map(sing))),
  ...MENU.flatMap((m) => m.modifiable ?? []),
]);
const inVocab = (w: string) => VOCAB.has(sing(w));

/** Token alignment (Levenshtein). Returns [heard, said] pairs; null on one side for an insertion or a deletion. */
function align(h: string[], t: string[]): [string | null, string | null][] {
  const n = h.length, m = t.length;
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (sing(h[i - 1]!) === sing(t[j - 1]!) ? 0 : 1));
  const out: [string | null, string | null][] = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i]![j] === d[i - 1]![j - 1]! + (sing(h[i - 1]!) === sing(t[j - 1]!) ? 0 : 1)) { out.push([h[i - 1]!, t[j - 1]!]); i--; j--; }
    else if (i > 0 && d[i]![j] === d[i - 1]![j]! + 1) { out.push([h[i - 1]!, null]); i--; }
    else { out.push([null, t[j - 1]!]); j--; }
  }
  return out.reverse();
}

type Row = Record<string, { status?: string; text?: string | null } | string>;
const seenIn = new Map<string, Set<string>>();       // heard word -> orders whose IRIS text contains it
const subs = new Map<string, Map<string, Set<string>>>(); // heard -> said -> orders where it replaced that word
let pairs = 0;
for (const [ordersPath, runPaths] of TUNING) {
  const truth = new Map((JSON.parse(readFileSync(ordersPath, "utf8")) as { id: string; text: string }[]).map((o) => [o.id, o.text]));
  for (const p of runPaths) {
    if (!existsSync(p)) { console.log("missing", p); continue; }
    for (const line of readFileSync(p, "utf8").split("\n").filter(Boolean)) {
      const r = JSON.parse(line) as Row;
      const said = truth.get(r.id as string);
      if (!said) continue;
      for (const [k, v] of Object.entries(r)) {
        if (!k.startsWith("iris") || typeof v !== "object" || v.status !== "completed" || !v.text) continue;
        // Each clip is one signing; three models reading it are not three independent examples, so count orders.
        const key = `${p}:${r.id}`;
        pairs++;
        const h = tokens(v.text), t = tokens(said);
        for (const w of new Set(h.map(sing))) { if (!seenIn.has(w)) seenIn.set(w, new Set()); seenIn.get(w)!.add(key); }
        for (const [a, b] of align(h, t)) {
          if (!a || !b || sing(a) === sing(b)) continue;
          const ha = sing(a), sb = sing(b);
          if (!subs.has(ha)) subs.set(ha, new Map());
          const m = subs.get(ha)!;
          if (!m.has(sb)) m.set(sb, new Set());
          m.get(sb)!.add(key);
        }
      }
    }
  }
}

const MIN_ORDERS = Number(process.env.MIN_ORDERS ?? 2);
const MIN_PRECISION = Number(process.env.MIN_PRECISION ?? 0.6);
const rules: { heard: string; means: string; orders: number; seen: number; precision: number }[] = [];
for (const [heard, m] of subs) {
  if (inVocab(heard)) continue;                         // never rewrite a word that already means something on the menu
  const seen = new Set([...(seenIn.get(heard) ?? [])].map((k) => k.split(":").at(-1))).size;
  for (const [means, keys] of m) {
    if (!inVocab(means)) continue;                      // only learn words that change the ticket
    const orders = new Set([...keys].map((k) => k.split(":").at(-1))).size;
    const precision = orders / seen;
    if (orders >= MIN_ORDERS && precision >= MIN_PRECISION) rules.push({ heard, means, orders, seen, precision: Math.round(precision * 100) / 100 });
  }
}
// Words that stand in for some number, but not always the same one ("your" for four, five and seven):
// they become "several", and Dirisha asks how many.
const NUMS = new Set(DIGITS.slice(1));
for (const [heard, m] of subs) {
  if (inVocab(heard) || rules.some((r) => r.heard === heard)) continue;
  const seen = new Set([...(seenIn.get(heard) ?? [])].map((k) => k.split(":").at(-1))).size;
  const numOrders = new Set([...m].filter(([means]) => NUMS.has(means)).flatMap(([, keys]) => [...keys].map((k) => k.split(":").at(-1)))).size;
  if (numOrders >= MIN_ORDERS && numOrders / seen >= MIN_PRECISION) rules.push({ heard, means: "several", orders: numOrders, seen, precision: Math.round((numOrders / seen) * 100) / 100 });
}
// One meaning per heard word: keep the best supported.
const best = new Map<string, (typeof rules)[number]>();
for (const r of rules.sort((a, b) => b.orders - a.orders || b.precision - a.precision)) if (!best.has(r.heard)) best.set(r.heard, r);
const out = [...best.values()].sort((a, b) => a.heard.localeCompare(b.heard));
writeFileSync("src/order/confusions.json", JSON.stringify({ learned_from: TUNING.map(([o]) => o), min_orders: MIN_ORDERS, min_precision: MIN_PRECISION, transcripts: pairs, rules: out }, null, 1) + "\n");
console.log(`learned ${out.length} rules from ${pairs} transcripts`);
for (const r of out) console.log(`  ${r.heard} -> ${r.means}  (${r.orders} of ${r.seen} orders)`);
