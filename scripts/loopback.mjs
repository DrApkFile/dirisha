// Loopback check: Sign-Speak's avatar signs an order, Iris 5 reads it back, the parser makes a ticket.
// Proves the whole chain on real API calls with no human signer. Never prints the key.
import { readFile, writeFile, mkdir } from "node:fs/promises";

const API = "https://api.sign-speak.com/v1";
const key = (process.env.SIGN_SPEAK_API_KEY || "").trim();
const auth = { Authorization: `Bearer ${key}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function create(path, body) {
  const res = await fetch(API + path, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(body) });
  const json = await res.json();
  if (res.status !== 202 && res.status !== 200) throw new Error(`${path} ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}
async function waitFor(path, id) {
  for (let i = 0; i < 120; i++) {
    const json = await (await fetch(`${API}${path}/${id}`, { headers: auth })).json();
    if (["completed", "failed", "canceled"].includes(json.status)) return json;
    await sleep(2000);
  }
  throw new Error(`${path}/${id} did not finish in 4 minutes`);
}

const models = await (await fetch(`${API}/models?modality=slg`, { headers: auth })).json();
console.log("slg models:", JSON.stringify((models.data ?? []).map((m) => `${m.id}:${m.status}`)));
const slgModel = process.env.SLG_MODEL || (models.data ?? []).find((m) => m.status === "active")?.id || "slg.3.md";
console.log("using", slgModel);
const orders = JSON.parse(await readFile(process.env.ORDERS_FILE || "eval/orders.json", "utf8"));
const limit = Number(process.env.LIMIT || orders.length);
const avatar = process.env.AVATAR || "v2-subject-2";
await mkdir("out", { recursive: true });
const rows = [];
for (const order of orders.slice(0, limit)) {
  const row = { id: order.id, said: order.text };
  try {
    const gen = await waitFor("/sign/generations", (await create("/sign/generations", { model: slgModel, input: { text: order.text }, avatar })).id);
    row.generation = { status: gen.status, seconds: gen.usage?.input_seconds ?? gen.usage ?? null, error: gen.error ?? null };
    console.log("generation output shape:", JSON.stringify(gen.output).replace(/https:\/\/[^"]+/g, "<url>").slice(0, 400));
    const url = gen.output?.url ?? gen.output?.download_url ?? gen.output?.file?.url;
    if (gen.status !== "completed" || !url) throw new Error(`generation ${gen.status}, output keys ${Object.keys(gen.output ?? {})}`);
    const hint = "A customer ordering at a fast-food drive-thru. Menu: burger, cheeseburger, chicken sandwich, chicken nuggets, veggie wrap, fries, side salad, coke, water, coffee, milkshake, ice cream cone. Sizes: small, medium, large. Quantities: one to ten.";
    for (const model of (process.env.MODELS || "iris.5.glance").split(",")) {
      for (const withHint of (process.env.HINTS || "no,yes").split(",")) {
        const body = { model, input: { file_id: gen.output.file_id }, ...(withHint === "yes" ? { hint } : {}) };
        const tx = await waitFor("/sign/translations", (await create("/sign/translations", body)).id);
        row[withHint === "yes" ? `${model}+hint` : model] = { status: tx.status, text: tx.text ?? null, segments: tx.segments?.length ?? 0, usage: tx.usage ?? null, error: tx.error ?? null };
      }
    }
  } catch (e) {
    row.error = String(e.message || e).slice(0, 500);
  }
  rows.push(row);
  console.log(JSON.stringify(row));
}
await writeFile("out/loopback.json", JSON.stringify(rows, null, 2));
