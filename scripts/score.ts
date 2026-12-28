// Scores a loopback run: did the text Iris 5 read back become the right ticket?
// Usage: npx tsx scripts/score.ts eval/orders.json loopback-rows.jsonl [model]
import { readFileSync } from "node:fs";
import { parseOrder } from "../src/order/parse";

type Line = [string, number, string | null];
interface Expected { id: string; text: string; lines: Line[]; questions: string[] }
interface Row { id: string; said: string; error?: string; [model: string]: unknown }

const [ordersPath, rowsPath, model = "iris.5.glance"] = process.argv.slice(2);
if (!ordersPath || !rowsPath) throw new Error("usage: score.ts orders.json rows.jsonl [model]");
const expected = new Map((JSON.parse(readFileSync(ordersPath, "utf8")) as Expected[]).map((o) => [o.id, o]));
const rows = readFileSync(rowsPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Row);

const key = (l: Line) => l.join("|");
let ticketOk = 0, textExact = 0, scored = 0, errors = 0, caught = 0, silentWrong = 0;
const misses: string[] = [];
for (const row of rows) {
  const exp = expected.get(row.id);
  const got = row[model] as { status: string; text: string | null } | undefined;
  if (!exp) continue;
  if (row.error || !got || got.status !== "completed" || got.text === null) { errors++; misses.push(`${row.id}: no result (${row.error ?? got?.status})`); continue; }
  scored++;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  if (norm(got.text) === norm(exp.text)) textExact++;
  const order = parseOrder(got.text);
  const lines = order.lines.map((l) => key([l.itemId, l.quantity, l.size])).sort();
  const want = exp.lines.map(key).sort();
  const qs = order.questions.map((q) => q.kind).sort();
  const ok = JSON.stringify(lines) === JSON.stringify(want) && JSON.stringify(qs) === JSON.stringify([...exp.questions].sort());
  if (ok) ticketOk++;
  else if (order.complete) silentWrong++;
  else caught++;
  if (!ok) misses.push(`${order.complete ? "SILENT" : "ASKED"} ` + `${row.id}: said "${exp.text}" | Iris heard "${got.text}" | ticket ${JSON.stringify(lines)} questions ${JSON.stringify(qs)} | wanted ${JSON.stringify(want)} ${JSON.stringify(exp.questions)}`);
}
console.log(JSON.stringify({ model, orders: rows.length, scored, errors, ticketCorrect: ticketOk, wrongButAsked: caught, wrongAndSilent: silentWrong, textExact }, null, 2));
for (const m of misses) console.log("MISS", m);
