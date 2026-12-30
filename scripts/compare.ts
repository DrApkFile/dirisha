// Scores one eval run under every setting: model, hint, parser version and two-model selection.
// Usage: npx tsx scripts/compare.ts eval/dev-orders.json eval/runs/dev-grid.jsonl
import { readFileSync } from "node:fs";
import { parseOrder } from "../src/order/parse";
import { parseOrder as parseDec28 } from "./baseline/parse-dec28";
import { selectTranscript } from "../src/order/select";
import { correctTranscript } from "../src/order/confusions";

type Line = [string, number, string | null];
interface Expected { id: string; text: string; lines: Line[]; questions: string[] }
type Result = { status: string; text: string | null; confidence: number | null; wall_ms?: number };
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith("--"));
const [ordersPath, ...runPaths] = args.filter((a) => !a.startsWith("--"));
const expected = new Map((JSON.parse(readFileSync(ordersPath!, "utf8")) as Expected[]).map((o) => [o.id, o]));
// Later files fill in results the earlier ones lack (a re-run of clips the API dropped).
const merged = new Map<string, Record<string, unknown>>();
for (const p of runPaths) for (const l of readFileSync(p!, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l) as Record<string, unknown>;
  const prev = merged.get(r.id as string) ?? {};
  for (const [k, v] of Object.entries(r)) {
    const ok = (x: unknown) => typeof x === "object" && x !== null && (x as { status?: string }).status === "completed";
    if (!(k in prev) || (k.startsWith("iris") && !ok(prev[k]) && ok(v))) prev[k] = v;
  }
  merged.set(r.id as string, prev);
}
const rows = [...merged.values()];
const keys = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => k.startsWith("iris"))))].sort();
const want = (e: Expected) => e.lines.map((l) => l.join("|")).sort().join(",") + "#" + [...e.questions].sort().join(",");
const got = (o: { lines: readonly { itemId: string; quantity: number; size: string | null }[]; questions: readonly { kind: string }[] }) =>
  o.lines.map((l) => `${l.itemId}|${l.quantity}|${l.size ?? ""}`).sort().join(",") + "#" + o.questions.map((q) => q.kind).sort().join(",");

function score(name: string, pick: (row: Record<string, unknown>) => { order: ReturnType<typeof parseOrder> } | null) {
  let exact = 0, caught = 0, silent = 0, missing = 0;
  const misses: string[] = [];
  for (const row of rows) {
    const e = expected.get(row.id as string);
    if (!e) continue;
    const p = pick(row);
    if (!p) { missing++; continue; }
    if (got(p.order) === want(e)) exact++;
    else if (p.order.complete) { silent++; misses.push(`SILENT ${row.id}`); }
    else { caught++; misses.push(`asked ${row.id}`); }
  }
  console.log(`${name.padEnd(46)} exact ${String(exact).padStart(2)}  caught ${String(caught).padStart(2)}  silent ${String(silent).padStart(2)}  missing ${missing}`);
  if (flags.includes("--misses")) console.log("   ", misses.join(" "));
}
const text = (row: Record<string, unknown>, k: string) => { const r = row[k] as Result | undefined; return r && r.status === "completed" && r.text !== null ? r : null; };
for (const k of keys) score(`${k} | Dec 28 parser`, (row) => { const r = text(row, k); return r ? { order: parseDec28(r.text!) as never } : null; });
for (const k of keys) score(`${k} | current parser`, (row) => { const r = text(row, k); return r ? { order: parseOrder(r.text!) } : null; });
for (const k of keys) score(`${k} | + learned mix-ups`, (row) => { const r = text(row, k); return r ? { order: parseOrder(correctTranscript(r.text!).text) } : null; });
for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
  const a = keys[i]!, b = keys[j]!;
  score(`select(${a}, ${b})`, (row) => {
    const ra = text(row, a), rb = text(row, b);
    if (!ra || !rb) return null;
    const s = selectTranscript([{ model: a, text: ra.text!, confidence: ra.confidence }, { model: b, text: rb.text!, confidence: rb.confidence }]);
    // A disagreement between models is shown to the driver as "please check", so it counts as a question.
    return { order: s.disagree ? { ...s.order, complete: false } : s.order };
  });
}
const lat = (k: string) => rows.map((r) => (r[k] as Result | undefined)?.wall_ms).filter((x): x is number => typeof x === "number").sort((x, y) => x - y);
for (const k of keys) { const l = lat(k); if (l.length) console.log(`latency ${k}: p50 ${l[Math.floor(l.length * 0.5)]} ms, p95 ${l[Math.min(l.length - 1, Math.floor(l.length * 0.95))]} ms, n=${l.length}`); }
// Reading the same clip several ways (as recorded, with a still lead-in, slowed) and keeping the clearest.
const sets = (process.env.SELECT_SETS ?? "").split(";").map((s) => s.split(",").map((x) => x.trim()).filter(Boolean)).filter((s) => s.length > 1);
for (const ks of sets) {
  score(`select(${ks.join(", ")})`, (row) => {
    const rs = ks.map((k) => text(row, k));
    if (rs.some((r) => !r)) return null;
    const s = selectTranscript(rs.map((r, i) => ({ model: ks[i]!, text: r!.text!, confidence: r!.confidence })));
    return { order: s.disagree ? { ...s.order, complete: false } : s.order };
  });
  // What the live site does: a disagreement is only a note to the crew, not a question, so it is scored as no question.
  score(`as the site runs it: select(${ks.join(", ")})`, (row) => {
    const rs = ks.map((k) => text(row, k));
    if (rs.some((r) => !r)) return null;
    return { order: selectTranscript(rs.map((r, i) => ({ model: ks[i]!, text: r!.text!, confidence: r!.confidence }))).order };
  });
}
