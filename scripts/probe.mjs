// Live probe of the Sign-Speak API. Reads the key from the SIGN_SPEAK_API_KEY
// environment variable (set as a GitHub Actions secret). Never prints the key.
import { writeFile, mkdir } from "node:fs/promises";

const API = "https://api.sign-speak.com";
const key = process.env.SIGN_SPEAK_API_KEY;
if (!key) {
  console.error("SIGN_SPEAK_API_KEY is not set");
  process.exit(2);
}

async function call(path, body, as = "json") {
  const started = Date.now();
  const res = await fetch(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-api-key": key },
    body: JSON.stringify(body),
  });
  const ms = Date.now() - started;
  const out = as === "blob" && res.ok ? Buffer.from(await res.arrayBuffer()) : await res.text();
  return { status: res.status, ms, out };
}

await mkdir("out", { recursive: true });
const report = { ranAt: new Date().toISOString(), checks: [] };

// 1. Sign production: an English reply rendered as signing (no clip needed).
const reply = process.env.REPLY_TEXT || "Your total is eight dollars. Please drive to the window.";
const prod = await call("/produce-sign", { english: reply, request_class: "BLOCKING", resolution: 512, model: "MALE" }, "blob");
if (prod.status === 200) await writeFile("out/reply.mp4", prod.out);
report.checks.push({ name: "produce-sign", status: prod.status, ms: prod.ms, bytes: prod.status === 200 ? prod.out.length : null, error: prod.status === 200 ? null : String(prod.out).slice(0, 300) });

// 2. Sign recognition on a clip, when one is given (URL to an mp4 we may use).
if (process.env.CLIP_URL) {
  const clip = Buffer.from(await (await fetch(process.env.CLIP_URL)).arrayBuffer()).toString("base64");
  for (const model of (process.env.MODELS || "iris.5.glance,SLR.2.sm").split(",")) {
    const rec = await call("/recognize-sign", { payload: clip, single_recognition_mode: true, request_class: "BLOCKING", model });
    report.checks.push({ name: `recognize-sign ${model}`, status: rec.status, ms: rec.ms, body: String(rec.out).slice(0, 2000) });
  }
}

await writeFile("out/report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.checks.map(({ body, ...c }) => c), null, 2));
