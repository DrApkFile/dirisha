// Freeze an eval set: the avatar signs each order once, and the MP4 is kept in eval/clips/<set>/<id>.mp4.
// Every later run reads these same files, so before/after scores compare like with like. Never prints the key.
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
const API = "https://api.sign-speak.com/v1";
const auth = { Authorization: `Bearer ${(process.env.SIGN_SPEAK_API_KEY || "").trim()}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const set = process.env.SET || "test";
const ordersSet = process.env.ORDERS || set;
const orders = JSON.parse(await readFile(ordersSet === "test" ? "eval/orders.json" : `eval/${ordersSet}-orders.json`, "utf8"));
const dir = `eval/clips/${set}`;
await mkdir(dir, { recursive: true });
const avatar = process.env.AVATAR || "v2-subject-2";
// Old sets keep their original idempotency keys so a re-run replays the same clips.
const keyFor = (o) => avatar === "v2-subject-2" ? `dirisha-${set}-${o.id}-v1` : `dirisha-${set}-${o.id}-${avatar}-v1`;
async function one(o) {
  const path = `${dir}/${o.id}.mp4`;
  try { await access(path); console.log("have", o.id); return; } catch {}
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${API}/sign/generations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": keyFor(o) }, body: JSON.stringify({ model: "slg.3.md", input: { text: o.text }, avatar }) });
    let gen = await res.json().catch(() => ({}));
    if (res.status === 429 || res.status >= 500) { await sleep(3000 * (attempt + 1)); continue; }
    if (res.status !== 202 && res.status !== 200) { console.log("FAIL", o.id, res.status, JSON.stringify(gen).slice(0, 300)); return; }
    for (let i = 0; i < 150 && !["completed", "failed", "canceled"].includes(gen.status); i++) { await sleep(2000); gen = await (await fetch(`${API}/sign/generations/${gen.id}`, { headers: auth })).json().catch(() => gen); }
    if (gen.status !== "completed") { console.log("FAIL", o.id, gen.status, JSON.stringify(gen.error)); return; }
    const bytes = Buffer.from(await (await fetch(gen.output.url)).arrayBuffer());
    await writeFile(path, bytes);
    console.log("saved", o.id, avatar, bytes.length, "bytes", gen.output.duration_sec ?? "", "s");
    return;
  }
  console.log("FAIL", o.id, "gave up after retries");
}
for (let i = 0; i < orders.length; i += 3) await Promise.all(orders.slice(i, i + 3).map(one));
