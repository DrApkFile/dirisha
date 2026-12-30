// Scores the language-model reader's answers: right first time / asked / wrong and not asked, next to the plain way
// and the three-reading pick. Usage: npx tsx scripts/llm-score.ts <orders.json> <llm.jsonl> <run.jsonl...>
import { readFileSync } from "node:fs";
import { ticketFrom } from "../src/order/reader";
import { selectTranscript } from "../src/order/select";
import { parseOrder as parseDec28 } from "./baseline/parse-dec28";
const [ordersPath, llmPath, ...runs] = process.argv.slice(2);
const orders = JSON.parse(readFileSync(ordersPath!, "utf8")) as { id: string; text: string; lines: [string, number, string | null][]; questions: string[] }[];
const llm = new Map(readFileSync(llmPath!, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return [r.id, r]; }));
const rows = new Map<string, Record<string, any>>();
for (const f of runs) for (const l of readFileSync(f!, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); rows.set(r.id, { ...(rows.get(r.id) ?? {}), ...r }); }
const KEYS = ["iris.5.glance", "iris.5.glance@pad", "iris.5.glance@padslow"];
const key = (o: any) => o.lines.map((l: any) => `${l.itemId}|${l.quantity}|${l.size ?? ""}`).sort().join(",") + "#" + o.questions.map((q: any) => q.kind).sort().join(",");
const want = (e: any) => e.lines.map((l: any) => `${l[0]}|${l[1]}|${l[2] ?? ""}`).sort().join(",") + "#" + [...e.questions].sort().join(",");
const tally = () => ({ right: 0, asked: 0, silent: 0 });
const t = { plain: tally(), pick: tally(), llm: tally() };
const add = (s: { right: number; asked: number; silent: number }, o: any, e: any) => { if (key(o) === want(e)) s.right++; else if (o.complete) s.silent++; else s.asked++; };
let n = 0; const misses: string[] = [];
for (const e of orders) {
  const row = rows.get(e.id); const a = llm.get(e.id);
  const rs = KEYS.map((k) => row?.[k]).filter((r) => r?.status === "completed");
  if (rs.length < 3 || !a) continue; n++;
  add(t.plain, parseDec28(rs[0].text), e);
  add(t.pick, selectTranscript(rs.map((r: any, i: number) => ({ model: KEYS[i]!, text: r.text, confidence: r.confidence }))).order, e);
  const o = a.answer ? ticketFrom(a.answer) : selectTranscript(rs.map((r: any, i: number) => ({ model: KEYS[i]!, text: r.text, confidence: r.confidence }))).order;
  add(t.llm, o, e);
  if (key(o) !== want(e)) misses.push(`${e.id} ${o.complete ? "SILENT" : "asked"} said "${e.text}" -> "${a.answer?.sentence}" ${JSON.stringify(a.answer?.unclear ?? [])}`);
}
console.log(`${ordersPath}: ${n} orders`);
for (const [k, s] of Object.entries(t)) console.log(`  ${k.padEnd(6)} right ${s.right} (${Math.round(100 * s.right / n)}%)  asked ${s.asked}  wrong-not-asked ${s.silent}`);
if (process.env.MISSES) console.log(misses.join("\n"));
