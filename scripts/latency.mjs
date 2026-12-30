// Times the Sign-Speak calls Dirisha makes, so the README's latency numbers come from a file.
// Writes eval/runs/latency-<date>.json. Never prints the key.
import { writeFile, mkdir } from "node:fs/promises";
const API = "https://api.sign-speak.com/v1";
const auth = { Authorization: `Bearer ${(process.env.SIGN_SPEAK_API_KEY || "").trim()}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const out = { measured_at: new Date().toISOString(), mint_ms: [], generation_ms: [], notes: "mint = POST /realtime/client_secrets with Dirisha's lane session; generation = create to completed for a 6-8 word reply" };
const session = { modalities: ["slr", "slg"], slr: { model: "iris.5.glance", interim: { model: "iris.5.glimpse", rate_hz: 3 }, sign_activity_detection: { enabled: true, autotrigger: true } }, slg: { avatar: "v2-subject-2", background: "solid", background_color: "#0B1224" } };
for (let i = 0; i < 10; i++) {
  const t0 = Date.now();
  const res = await fetch(`${API}/realtime/client_secrets`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Sign-Speak-Beta": "sign-activity-detection" }, body: JSON.stringify({ session, expires_after_seconds: 10 }) });
  await res.text();
  if (res.ok) out.mint_ms.push(Date.now() - t0); else out.mint_error = res.status;
  await sleep(500);
}
const replies = ["Please drive to the first window.", "What size cola: small, medium or large?", "Sorry, we are out of that today.", "Your food will be ready in two minutes.", "You ordered one burger. Is that right?", "Thank you! Have a good day."];
for (const text of replies) {
  const t0 = Date.now();
  let g = await (await fetch(`${API}/sign/generations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ model: "slg.3.md", input: { text }, avatar: "v2-subject-2" }) })).json();
  for (let i = 0; i < 120 && !["completed", "failed", "canceled"].includes(g.status); i++) { await sleep(1000); g = await (await fetch(`${API}/sign/generations/${g.id}`, { headers: auth })).json(); }
  if (g.status === "completed") out.generation_ms.push(Date.now() - t0); else out.generation_error = g.status;
}
out.summary = {
  mint: { n: out.mint_ms.length, p50: pct(out.mint_ms, 0.5), p95: pct(out.mint_ms, 0.95) },
  generation: { n: out.generation_ms.length, p50: pct(out.generation_ms, 0.5), p95: pct(out.generation_ms, 0.95) },
};
console.log(JSON.stringify(out.summary));
await mkdir("eval/runs", { recursive: true });
await writeFile(`eval/runs/latency-${out.measured_at.slice(0, 10)}.json`, JSON.stringify(out, null, 2) + "\n");
