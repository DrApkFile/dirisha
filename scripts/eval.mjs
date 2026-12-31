// Run Iris 5 on the frozen clips of one eval set and keep every raw answer.
// Writes eval/runs/<set>-<label>.jsonl: one row per clip with each model/hint result, latency and confidence.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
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
// How the clip is captured before IRIS 5 reads it. raw = as frozen. pad = half a second of still frames
// before and after (a drive-thru camera is already running when the driver starts). slow = played at 0.75x.
const variants = (process.env.VARIANTS || "raw").split(",").map((s) => s.trim()).filter(Boolean);
const FILTERS = {
  pad: "tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  pad1: "tpad=start_duration=1:start_mode=clone:stop_duration=1:stop_mode=clone",
  slow: "setpts=PTS/0.75",
  padslow: "setpts=PTS/0.75,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  pad25: "fps=25,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  slow60pad: "setpts=PTS/0.6,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  fast125pad: "setpts=PTS/1.25,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  zoompad: "crop=iw*0.8:ih*0.8:iw*0.1:ih*0.05,scale=iw*1.25:ih*1.25,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  // Sign-Speak's live models take 15 or 30 frames a second; the avatar clips are 40. Resample to what the model is built for.
  fps30pad: "fps=30,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  fps15pad: "fps=15,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  // Mirror image: tests whether IRIS 5 reads the other hand better (left-handed signers exist).
  flippad: "hflip,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
  // More contrast and sharper edges, for dark clothes on a dark backdrop.
  sharppad: "eq=contrast=1.25:brightness=0.04,unsharp=5:5:1.0,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
};
// Carrier: a short clip of the avatar signing a greeting, put in front of the order. IRIS 5 is built for
// sentences of 10 to 20 seconds and loses the first sign of a clip; a carrier gives it a running start and
// sentence context, the way speech systems prime a recogniser. Made once per avatar, then kept.
const CARRIER_TEXT = process.env.CARRIER_TEXT || "Hello, I am ordering food.";
const CARRIER_AVATAR = process.env.CARRIER_AVATAR || "v2-subject-2";
async function carrierFile() {
  const f = `eval/carriers/${CARRIER_AVATAR}.mp4`;
  try { await readFile(f); return f; } catch {}
  await mkdir("eval/carriers", { recursive: true });
  const key = `dirisha-carrier-${CARRIER_AVATAR}-${CARRIER_TEXT}`.replace(/[^A-Za-z0-9-]/g, "-").slice(0, 120);
  const { json: job } = await getJson(`${API}/sign/generations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify({ model: "slg.3.md", input: { text: CARRIER_TEXT }, avatar: CARRIER_AVATAR }) });
  for (let i = 0; i < 120; i++) {
    const { json: g } = await getJson(`${API}/sign/generations/${job.id}`, { headers: auth });
    if (g.status === "completed") { const b = Buffer.from(await (await fetch(g.output.url)).arrayBuffer()); await writeFile(f, b); console.log("carrier made", CARRIER_AVATAR, b.length); return f; }
    if (g.status === "failed") throw new Error("carrier failed");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("carrier timed out");
}
async function prepare(path, variant) {
  if (variant === "raw") return readFile(path);
  if (variant === "carrier") {
    const c = await carrierFile();
    const out = `/tmp/carrier-${path.replace(/\W/g, "_")}.mp4`;
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", c, "-i", path, "-filter_complex", "[0:v]fps=30,scale=668:512,setsar=1[a];[1:v]fps=30,scale=668:512,setsar=1,tpad=start_duration=0.3:start_mode=clone:stop_duration=0.5:stop_mode=clone[b];[a][b]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out]);
    return readFile(out);
  }
  const out = `/tmp/${variant}-${path.replace(/\W/g, "_")}.mp4`;
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", path, "-vf", `${FILTERS[variant]},scale=trunc(iw/2)*2:trunc(ih/2)*2`, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out]);
  return readFile(out);
}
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
  const row = { id: o.id, said: o.text };
  const tasks = [];
  const clip = {};
  for (const v of variants) clip[v] = (await prepare(`eval/clips/${set}/${o.id}.mp4`, v)).toString("base64");
  for (const v of variants) for (const m of models) for (const h of hintKeys) tasks.push([m, h, v]);
  // Three at a time: nine large inline uploads at once made the API drop some.
  for (let i = 0; i < tasks.length; i += 3) {
    await Promise.all(tasks.slice(i, i + 3).map(([m, h, v]) => translate(clip[v], m, hints[h]).then((r) => {
      row[`${m}${h === "none" ? "" : `+${h}`}${v === "raw" ? "" : `@${v}`}`] = r;
    })));
  }
  rows.push(row);
  // Written after every clip, so a run that is cut off still keeps what it measured.
  await writeFile(`eval/runs/${set}-${label}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(JSON.stringify({ id: row.id, ...Object.fromEntries(Object.entries(row).filter(([k]) => k.startsWith("iris")).map(([k, v]) => [k, v.text ?? v.status])) }));
}
await writeFile(`eval/runs/${set}-${label}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const { json: usage } = await getJson(`${API}/usage`, { headers: auth });
console.log("USAGE", JSON.stringify(usage).slice(0, 1500));
