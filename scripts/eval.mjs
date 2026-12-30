// Run Iris 5 on the frozen clips of one eval set and keep every raw answer.
// Writes eval/runs/<set>-<label>.jsonl: one row per clip with each model/hint result, latency and confidence.
import { readFile, writeFile, mkdir } from "node:fs/promises";
const API = "https://api.sign-speak.com/v1";
const auth = { Authorization: `Bearer ${(process.env.SIGN_SPEAK_API_KEY || "").trim()}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const set = process.env.SET || "test";
const label = process.env.LABEL || "run";
const models = (process.env.MODELS || "iris.5.glance").split(",").map((s) => s.trim()).filter(Boolean);
const hints = { none: null, short: "Fast-food drive-thru order", menu: "Fast-food drive-thru order. Menu: burger, cheeseburger, chicken sandwich, nuggets, veggie wrap, fries, side salad, coke, water, coffee, milkshake, ice cream cone. Sizes small, medium, large." };
const hintKeys = (process.env.HINTS || "none").split(",").map((s) => s.trim());
const orders = JSON.parse(await readFile(set === "test" ? "eval/orders.json" : `eval/${set}-orders.json`, "utf8"));
const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
await mkdir("eval/runs", { recursive: true });

async function translate(data, model, hint) {
  const t0 = Date.now();
  const body = { model, input: { data, mime_type: "video/mp4" }, ...(hint ? { hint } : {}) };
  const res = await fetch(`${API}/sign/translations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(body) });
  let tx = await res.json();
  if (res.status !== 202 && res.status !== 200) return { status: "error", http: res.status, error: tx.error ?? tx };
  for (let i = 0; i < 300 && !["completed", "failed", "canceled"].includes(tx.status); i++) { await sleep(1000); tx = await (await fetch(`${API}/sign/translations/${tx.id}`, { headers: auth })).json(); }
  return { status: tx.status, text: tx.text ?? null, confidence: tx.confidence ?? null, segments: (tx.segments ?? []).map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text })), seconds: tx.usage?.input_seconds ?? null, model_snapshot: tx.model ?? null, wall_ms: Date.now() - t0, error: tx.error ?? null };
}

const rows = [];
for (const o of orders) {
  if (only && !only.has(o.id)) continue;
  const data = (await readFile(`eval/clips/${set}/${o.id}.mp4`)).toString("base64");
  const row = { id: o.id, said: o.text };
  const jobs = [];
  for (const m of models) for (const h of hintKeys) jobs.push(translate(data, m, hints[h]).then((r) => { row[h === "none" ? m : `${m}+${h}`] = r; }));
  await Promise.all(jobs);
  rows.push(row);
  console.log(JSON.stringify({ id: row.id, ...Object.fromEntries(Object.entries(row).filter(([k]) => k.startsWith("iris")).map(([k, v]) => [k, v.text ?? v.status])) }));
}
await writeFile(`eval/runs/${set}-${label}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const usage = await (await fetch(`${API}/usage`, { headers: auth })).json();
console.log("USAGE", JSON.stringify(usage).slice(0, 1500));
