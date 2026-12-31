// Can IRIS 5 read fingerspelling? Sign-Speak's avatar fingerspells six menu words, IRIS 5 reads each clip
// as filmed and with a still lead-in, and we print what came back. Small and priced: 12 avatar clips, 24 readings.
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const API = "https://api.sign-speak.com/v1";
const auth = { Authorization: `Bearer ${(process.env.SIGN_SPEAK_API_KEY || "").trim()}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function j(path, init) { const r = await fetch(API + path, init); const b = await r.json(); if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(b).slice(0, 200)}`); return b; }
async function waitDone(path, id) { for (let i = 0; i < 150; i++) { const g = await j(`${path}/${id}`, { headers: auth }); if (["completed", "failed", "canceled"].includes(g.status)) return g; await sleep(2000); } throw new Error("timeout"); }
const words = (process.env.WORDS || "MILKSHAKE,COKE,WATER,FRIES,WRAP,COFFEE").split(",");
const allForms = { dashes: (w) => w.split("").join("-"), spaced: (w) => w.split("").join(" ") };
const forms = Object.fromEntries(Object.entries(allForms).filter(([k]) => (process.env.FORMS || "dashes,spaced").split(",").includes(k)));
await mkdir("eval/runs", { recursive: true });
const rows = [];
for (const w of words) for (const [fname, f] of Object.entries(forms)) {
  const text = f(w);
  const gen = await j("/sign/generations", { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": `dirisha-fs-${fname}-${w}` }, body: JSON.stringify({ model: "slg.3.md", input: { text }, avatar: "v2-subject-2" }) });
  const g = await waitDone("/sign/generations", gen.id);
  if (g.status !== "completed") { rows.push({ word: w, form: fname, error: g.error }); continue; }
  const path = `/tmp/fs-${fname}-${w}.mp4`;
  await writeFile(path, Buffer.from(await (await fetch(g.output.url)).arrayBuffer()));
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", path, "-vf", "tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", `${path}.pad.mp4`]);
  const reads = {};
  for (const [v, p] of [["raw", path], ["pad", `${path}.pad.mp4`]]) {
    const data = (await readFile(p)).toString("base64");
    const t = await j("/sign/translations", { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": `dirisha-fs-read-${fname}-${w}-${v}` }, body: JSON.stringify({ model: "iris.5.glance", input: { data, mime_type: "video/mp4" } }) });
    const r = await waitDone("/sign/translations", t.id);
    reads[v] = r.text;
  }
  const row = { word: w, form: fname, signed: g.segments?.map((s) => s.text).join(" | ") ?? null, seconds: g.output?.duration_sec ?? null, read: reads };
  if (process.env.SAVE_SAMPLE && process.env.SAVE_SAMPLE === `${w}:${fname}`) {
    // Keep this clip and its as-filmed reading as the site's spelled sample, so pressing it costs nothing.
    await writeFile(`public/samples/${process.env.SAMPLE_ID || "s4"}.mp4`, await readFile(path));
    const outs = JSON.parse(await readFile("public/samples/outputs.json", "utf8"));
    outs.samples[process.env.SAMPLE_ID || "s4"] = { status: "completed", text: reads.raw, confidence: null, segments: [], model_snapshot: "iris.5.glance", wall_ms: 0, note: "as filmed; fingerspelled by Sign-Speak's avatar", recorded_at: new Date().toISOString() };
    await writeFile("public/samples/outputs.json", JSON.stringify(outs, null, 2) + "\n");
    console.log("saved sample", process.env.SAMPLE_ID || "s4", JSON.stringify(reads.raw));
  }
  rows.push(row);
  console.log(JSON.stringify(row));
}
await writeFile(`eval/runs/fingerspell-${process.env.LABEL || "probe"}.jsonl`, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
