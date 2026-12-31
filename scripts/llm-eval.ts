// Runs the language-model reader on readings already recorded from IRIS 5 (no new IRIS 5 calls) and saves its answers.
// Usage (in Actions, with GROQ_API_KEY): npx tsx scripts/llm-eval.ts <orders.json> <out.jsonl> <run.jsonl...>
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { readWithGroq, readWithGroqV2, GROQ_MODEL } from "../src/order/reader";
const V2 = process.env.READER === "v2";
const key = (process.env.GROQ_API_KEY ?? "").trim();
if (!key) throw new Error("GROQ_API_KEY is not set");
const model = process.env.LLM_MODEL && !process.env.LLM_MODEL.startsWith("iris") ? process.env.LLM_MODEL : GROQ_MODEL;
const KEYS = (process.env.READ_KEYS || "iris.5.glance,iris.5.glance@pad,iris.5.glance@padslow").split(",");
const [ordersPath, outPath, ...runs] = process.argv.slice(2);
const orders = JSON.parse(readFileSync(ordersPath!, "utf8")) as { id: string }[];
const rows = new Map<string, Record<string, any>>();
for (const f of runs) for (const l of readFileSync(f!, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); rows.set(r.id, { ...(rows.get(r.id) ?? {}), ...r }); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const out: string[] = [];
mkdirSync("eval/runs", { recursive: true });
writeFileSync(outPath!, "");
const deadline = Date.now() + Number(process.env.LLM_MAX_MIN ?? "25") * 60_000;
for (const o of orders) {
  if (Date.now() > deadline) { console.log("time cap reached, stopping early"); break; }
  const row = rows.get(o.id);
  const readings = KEYS.map((k) => row?.[k]).filter((r) => r?.status === "completed" && typeof r.text === "string").map((r) => r.text as string);
  if (readings.length < KEYS.length) { console.log("skip", o.id); continue; }
  let ans = null, err: string | null = null; const t0 = Date.now();
  for (let a = 0; a < 6; a++) {
    try { const sig = AbortSignal.timeout(90_000); ans = V2 ? await readWithGroqV2(readings, key, model, sig) : await readWithGroq(readings, key, model, sig); err = null; break; }
    catch (e: any) { err = String(e.message).slice(0, 200); if (e.status === 429 && (e.retryAfter || 0) > 60) { console.log(`rate limited for ${e.retryAfter}s: ${err}`); break; } if (e.name === "TimeoutError" || e.status === 429 || e.status >= 500) { await sleep(((e.retryAfter || 0) * 1000) || 4000 * (a + 1)); continue; } break; }
  }
  const rec = { id: o.id, model, reader: V2 ? "v2" : "v1", readings, answer: ans, error: err, wall_ms: Date.now() - t0 };
  out.push(JSON.stringify(rec));
  appendFileSync(outPath!, JSON.stringify(rec) + "\n");
  console.log(JSON.stringify({ id: o.id, answer: ans, error: err }));
  await sleep(2200);
}

console.log("wrote", out.length, "answers to", outPath);
