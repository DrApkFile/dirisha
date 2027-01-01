// Scores the unseen orders counting "no X" / "extra X" changes as well as items, numbers and sizes.
// Usage: npx tsx scripts/score-modifiers.ts <orders.json> <run.jsonl>
import { readFileSync } from "node:fs";
import { selectTranscript } from "../src/order/select";
import { parseOrder } from "../src/order/parse";
import { withCaution } from "../src/order/caution";
import { parseOrder as parseDec28 } from "./baseline/parse-dec28";
const [ordersPath, ...runs] = process.argv.slice(2);
const orders = JSON.parse(readFileSync(ordersPath!, "utf8"));
const rows = new Map<string, any>();
for (const f of runs) for (const l of readFileSync(f!, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); rows.set(r.id, { ...(rows.get(r.id) ?? {}), ...r }); }
const KEYS = ["iris.5.glance", "iris.5.glance@pad", "iris.5.glance@padslow"];
const k1 = (o: any) => o.lines.map((l: any) => `${l.itemId}|${l.quantity}|${l.size ?? ""}`).sort().join(",") + "#" + o.questions.map((q: any) => q.kind).sort().join(",");
const k2 = (o: any) => o.lines.map((l: any) => `${l.itemId}|${l.quantity}|${l.size ?? ""}|${[...l.without].sort()}|${[...l.extra].sort()}`).sort().join(",") + "#" + o.questions.map((q: any) => q.kind).sort().join(",");
let n = 0, r1 = 0, r2 = 0, neg = 0, p1 = 0, p2 = 0, silentMods = 0, modQ = 0, plainSilentMods = 0;
for (const e of orders) {
  const row = rows.get(e.id); const rs = KEYS.map((k) => row?.[k]).filter((r) => r?.status === "completed");
  if (rs.length < 3) continue; n++;
  const truth = parseOrder(e.text);
  if (truth.questions.length || e.questions.length) { /* orders meant to ask */ }
  const sel = selectTranscript(rs.map((r: any, i: number) => ({ model: KEYS[i]!, text: r.text, confidence: r.confidence ?? null })));
  const o = withCaution(sel.order, [], (process.env.RULES ?? "lookalike").split(",") as any, sel.chosen.text);
  if (o.complete && k2(o) !== k2(truth) && e.questions.length === 0) silentMods++;
  if (o.questions.some((q: any) => q.kind === "needs_modifier")) modQ++;
  const wantKey1 = e.lines.map((l: any) => `${l[0]}|${l[1]}|${l[2] ?? ""}`).sort().join(",") + "#" + [...e.questions].sort().join(",");
  if (k1(o) === wantKey1) r1++;
  if (truth.lines.some((l) => l.without.length || l.extra.length)) neg++;
  if (k1(o) === wantKey1 && (e.questions.length > 0 || k2(o) === k2(truth))) r2++;
  const pl: any = parseDec28(rs[0].text);
  const plFull = { ...pl, lines: pl.lines.map((l: any) => ({ without: [], extra: [], ...l })) };
  if (e.questions.length === 0 && pl.complete && !(k1(pl) === wantKey1 && k2(plFull) === k2(truth))) plainSilentMods++;
  if (k1(pl) === wantKey1) { p1++; if (e.questions.length > 0 || k2({ ...pl, lines: pl.lines.map((l: any) => ({ without: [], extra: [], ...l })) }) === k2(truth)) p2++; }
}
console.log(`${ordersPath} ${runs[0]?.split("/").pop()}: ${n} orders, ${neg} with a "no/extra X"; right first time ${r1}; right counting "no/extra X" too ${r2}; plain ${p1} -> ${p2}; wrong with no question counting "no X" ${silentMods}; orders asked "no what?" ${modQ}; plain wrong with no question counting "no X" ${plainSilentMods}`);
