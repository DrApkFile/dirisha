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
const ordersSet = process.env.ORDERS || set;
const orders = JSON.parse(await readFile(ordersSet === "test" ? "eval/orders.json" : `eval/${ordersSet}-orders.json`, "utf8"));
const only = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
await mkdir("eval/runs", { recursive: true });

async function getJson(url, init, tries = 6) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, init);
      const body = await res.text();
      const json = JSON.parse(body);
      if ((res.status === 429 || res.status >= 500) && i < tries) { await sleep(2000 * (i + 1)); continue; }
      return { res, json };
    } catch (e) {
      if (i >= tries) return { res: { status: 0 }, json: { error: { code: "transport", message: String(e).slice(0, 200) } } };
      await sleep(2000 * (i + 1));
    }
  }
}

async function translate(data, model, hint) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await translateOnce(data, model, hint);
    if (r.status === "completed" || r.status === "failed") return { ...r, attempts: attempt + 1 };
    await sleep(3000);
  }
  return translateOnce(data, model, hint);
}

async function translateOnce(data, model, hint) {
  const t0 = Date.now();
  const body = { model, input: { data, mime_type: "video/mp4" }, ...(hint ? { hint } : {}) };
  const { res, json: created } = await getJson(`${API}/sign/translations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(body) });
  if ((res.status !== 202 && res.status !== 200) || !created.id) return { status: "error", http: res.status, error: created.error ?? created };
  let tx = created;
  for (let i = 0; i < 300 && !["completed", "failed", "canceled"].includes(tx.status); i++) {
    await sleep(1000);
    const { json } = await getJson(`${API}/sign/translations/${created.id}`, { headers: auth });
    if (json && json.id) tx = json;
  }
  return { status: tx.status, text: tx.text ?? null, confidence: tx.confidence ?? null, segments: (tx.segments ?? []).map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text })), seconds: tx.usage?.input_seconds ?? null, model_snapshot: tx.model ?? null, wall_ms: Date.now() - t0, error: tx.error ?? null };
}

const rows = [];
for (const o of orders) {
  if (only && !only.has(o.id)) continue;
  const data = (await readFile(`eval/clips/${set}/${o.id}.mp4`)).toString("base64");
  const row = { id: o.id, said: o.text };
  const tasks = [];
  for (const m of models) for (const h of hintKeys) tasks.push([m, h]);
  // Three at a time: nine large inline uploads at once made the API drop some.
  for (let i = 0; i < tasks.length; i += 3) {
    await Promise.all(tasks.slice(i, i + 3).map(([m, h]) => translate(data, m, hints[h]).then((r) => { row[h === "none" ? m : `${m}+${h}`] = r; })));
  }
  rows.push(row);
  // Written after every clip, so a run that is cut off still keeps what it measured.
  await writeFile(`eval/runs/${set}-${label}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(JSON.stringify({ id: row.id, ...Object.fromEntries(Object.entries(row).filter(([k]) => k.startsWith("iris")).map(([k, v]) => [k, v.text ?? v.status])) }));
}
await writeFile(`eval/runs/${set}-${label}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const { json: usage } = await getJson(`${API}/usage`, { headers: auth });
console.log("USAGE", JSON.stringify(usage).slice(0, 1500));
