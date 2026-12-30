// Records IRIS 5's real answers for the three sample clips, so the page can show them instantly.
// The page labels them as recorded, with the time, and offers "Run it live now" for a fresh call.
import { readFile, writeFile } from "node:fs/promises";
const API = "https://api.sign-speak.com/v1";
const auth = { Authorization: `Bearer ${(process.env.SIGN_SPEAK_API_KEY || "").trim()}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const model = process.env.MODEL || "iris.5.glance";
const out = { model, recorded_at: new Date().toISOString(), samples: {} };
for (const id of ["s1", "s2", "s3"]) {
  const data = (await readFile(`public/samples/${id}.mp4`)).toString("base64");
  const t0 = Date.now();
  let tx = await (await fetch(`${API}/sign/translations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ model, input: { data, mime_type: "video/mp4" } }) })).json();
  for (let i = 0; i < 200 && !["completed", "failed", "canceled"].includes(tx.status); i++) { await sleep(1500); tx = await (await fetch(`${API}/sign/translations/${tx.id}`, { headers: auth })).json(); }
  out.samples[id] = { status: tx.status, text: tx.text ?? null, confidence: tx.confidence ?? null, segments: (tx.segments ?? []).map((s) => ({ id: s.id, start: s.start, end: s.end, text: s.text })), model_snapshot: tx.model ?? null, wall_ms: Date.now() - t0 };
  console.log(id, JSON.stringify(out.samples[id]));
}
await writeFile("public/samples/outputs.json", JSON.stringify(out, null, 2) + "\n");
