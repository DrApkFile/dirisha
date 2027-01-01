// Tuning only: compares ways of combining several IRIS 5 readings of one clip into one ticket.
// Usage: KEYS=k1,k2,... npx tsx scripts/merge-eval.ts <orders.json> <run.jsonl...>
import { readFileSync } from "node:fs";
import { parseOrder } from "../src/order/parse";
import { selectTranscript } from "../src/order/select";
import { mergeReadings } from "../src/order/merge";
import { withCaution, type CautionRule } from "../src/order/caution";
import { parseOrder as parseDec28 } from "./baseline/parse-dec28";
const [ordersPath, ...runs] = process.argv.slice(2);
const orders = JSON.parse(readFileSync(ordersPath!, "utf8")) as { id: string; text: string; lines: [string, number, string | null][]; questions: string[] }[];
const rows = new Map<string, Record<string, any>>();
for (const f of runs) for (const l of readFileSync(f!, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); rows.set(r.id, { ...(rows.get(r.id) ?? {}), ...r }); }
const KEYS = (process.env.KEYS || "iris.5.glance,iris.5.glance@pad,iris.5.glance@padslow").split(",");
const key = (o: any) => o.lines.map((l: any) => `${l.itemId}|${l.quantity}|${l.size ?? ""}`).sort().join(",") + "#" + o.questions.map((q: any) => q.kind).sort().join(",");
const want = (e: any) => e.lines.map((l: any) => `${l[0]}|${l[1]}|${l[2] ?? ""}`).sort().join(",") + "#" + [...e.questions].sort().join(",");
type T = { right: number; asked: number; silent: number };
const tallies: Record<string, T> = {};
const add = (name: string, o: any, e: any) => { const s = (tallies[name] ??= { right: 0, asked: 0, silent: 0 }); if (key(o) === want(e)) s.right++; else if (o.complete) s.silent++; else s.asked++; };
const extra: Record<string, number> = {}, lost: Record<string, number> = {};
let n = 0, oracle = 0; const misses: string[] = [];
for (const e of orders) {
  const row = rows.get(e.id);
  const rs = KEYS.map((k) => row?.[k]).filter((r) => r?.status === "completed" && typeof r.text === "string");
  if (rs.length < KEYS.length) continue;
  n++;
  const texts = rs.map((r: any) => r.text as string);
  add("plain", parseDec28(texts[0]!), e);
  const sel = selectTranscript(texts.map((t, i) => ({ model: KEYS[i]!, text: t, confidence: rs[i].confidence ?? null })));
  const picked = sel.order;
  add("pick", picked, e);
  // CAUTION=count,item,lookalike: ask on slots where the readings disagree (src/order/caution.ts).
  for (const set of (process.env.CAUTION ?? "").split(";").filter(Boolean)) {
    const c = withCaution(picked, texts, set.split(",") as CautionRule[], sel.chosen.text);
    add(`+${set}`, c, e);
    if (c.questions.length > picked.questions.length) extra[set] = (extra[set] ?? 0) + 1;
    if (key(picked) === want(e) && key(c) !== want(e)) lost[set] = (lost[set] ?? 0) + 1;
  }
  for (const v of ["vote", "union", "votePick"] as const) {
    const m = mergeReadings(texts, v);
    add(v, m, e);
    if (v === (process.env.SHOW || "vote") && key(m) !== want(e)) misses.push(`${e.id} ${m.complete ? "SILENT" : "asked"} "${e.text}" -> ${key(m)} | ${texts.join(" / ")}`);
  }
  if (texts.some((t) => key(parseOrder(t)) === want(e))) oracle++;
}
console.log(`${ordersPath} ${KEYS.length} readings: ${n} orders; any single reading right: ${oracle} (${Math.round(100 * oracle / n)}%)`);
for (const [k, s] of Object.entries(tallies)) console.log(`  ${k.padEnd(9)} right ${s.right} (${Math.round(100 * s.right / n)}%)  asked ${s.asked}  wrong-not-asked ${s.silent}`);
for (const k of Object.keys(extra)) console.log(`  +${k}: extra questions on ${extra[k]} orders; right tickets that now get a question: ${lost[k] ?? 0}`);
if (process.env.MISSES) console.log(misses.join("\n"));
