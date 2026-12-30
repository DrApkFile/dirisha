// Measures what a driver actually goes through. For each signed order (orders with no question expected),
// an honest driver answers Dirisha's questions with the buttons Dirisha shows, then checks the read-back
// and fixes any wrong slot by tapping (number, size, missing or extra item). We count the taps.
// The plain baseline has no questions and no slot repair: if its ticket is wrong, the driver must sign again.
// Usage: npx tsx scripts/simulate.ts <orders.json> <run.jsonl...> [--model iris.5.glance] [--learned]
import { readFileSync } from "node:fs";
import { MENU } from "../src/order/menu";
import { answerItem, answerQuantity, answerSize, parseOrder, type ParsedOrder } from "../src/order/parse";
import { parseOrder as parseDec28 } from "./baseline/parse-dec28";
import { addItem, dismissQuestion, removeLine, setQuantity, setSize } from "../src/order/edit";
import { correctTranscript } from "../src/order/confusions";

type Line = [string, number, string | null];
interface Expected { id: string; text: string; lines: Line[]; questions: string[] }
const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string, d: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1]! : d; };
const model = opt("--model", "iris.5.glance");
const files = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1]!.startsWith("--model")));
const [ordersPath, ...runPaths] = files;
const expected = (JSON.parse(readFileSync(ordersPath!, "utf8")) as Expected[]).filter((o) => o.questions.length === 0);
const texts = new Map<string, string>();
for (const p of runPaths) for (const l of readFileSync(p!, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l); const v = r[model];
  if (v?.status === "completed" && v.text != null) texts.set(r.id, v.text);
}
const key = (l: { itemId: string; quantity: number; size: string | null }) => `${l.itemId}|${l.quantity}|${l.size ?? ""}`;
const same = (o: ParsedOrder, e: Expected) => o.questions.length === 0 &&
  o.lines.map(key).sort().join(",") === e.lines.map((l) => `${l[0]}|${l[1]}|${l[2] ?? ""}`).sort().join(",");

function drive(start: ParsedOrder, e: Expected): { taps: number; ok: boolean } {
  let o = start, taps = 0;
  const want = (id: string) => e.lines.find((l) => l[0] === id);
  for (let guard = 0; o.questions.length && guard < 20; guard++) {
    const q = o.questions[0]!;
    taps++;
    if (q.kind === "needs_size") { const w = want(q.itemId); o = w?.[2] ? answerSize(o, 0, w[2] as never) : dismissQuestion(o, 0); }
    else if (q.kind === "needs_quantity") { const w = want(q.itemId); o = w ? answerQuantity(o, 0, w[1]) : dismissQuestion(o, 0); }
    else if (q.kind === "ambiguous_item") {
      const pick = q.options.find((n) => { const m = MENU.find((x) => x.name === n); return m && want(m.id) && !o.lines.some((l) => l.itemId === m.id); });
      o = pick ? answerItem(o, 0, pick) : dismissQuestion(o, 0);
    } else o = dismissQuestion(o, 0); // unknown word: the driver adds what's missing from the menu at the read-back
  }
  // Read-back: fix each slot that is wrong.
  for (let i = o.lines.length - 1; i >= 0; i--) if (!want(o.lines[i]!.itemId)) { o = removeLine(o, i); taps++; }
  for (const [id, qty, size] of e.lines) {
    let i = o.lines.findIndex((l) => l.itemId === id);
    if (i < 0) {
      o = addItem(o, id); taps++;
      if (o.questions.length) { o = answerSize(o, o.questions.length - 1, size as never); taps++; }
      i = o.lines.findIndex((l) => l.itemId === id);
    }
    if (i < 0) continue;
    if (o.lines[i]!.quantity !== qty) { o = setQuantity(o, i, qty); taps++; }
    if ((o.lines[i]!.size ?? null) !== size) { o = setSize(o, i, size as never); taps++; }
  }
  return { taps, ok: same(o, e) };
}

let base = 0, first = 0, within2 = 0, within4 = 0, n = 0;
const tapList: number[] = [];
for (const e of expected) {
  const raw = texts.get(e.id);
  if (raw == null) continue;
  n++;
  if (same(parseDec28(raw) as never, e)) base++;
  const text = flag("--learned") ? correctTranscript(raw).text : raw;
  const o = parseOrder(text);
  if (same(o, e)) first++;
  const d = drive(o, e);
  if (!d.ok) { console.log("NOT FIXED", e.id); continue; }
  tapList.push(d.taps);
  if (d.taps <= 2) within2++;
  if (d.taps <= 4) within4++;
}
tapList.sort((a, b) => a - b);
console.log(`${ordersPath} ${model}${flag("--learned") ? " +learned" : ""}: ${n} plain orders`);
console.log(`  plain baseline (IRIS 5 text straight to a ticket, no questions): right ${base}/${n}`);
console.log(`  Dirisha right first time: ${first}/${n}`);
console.log(`  Dirisha right with at most 2 taps, no signing again: ${within2}/${n}; at most 4 taps: ${within4}/${n}; median taps ${tapList[Math.floor(tapList.length / 2)] ?? "-"}`);
