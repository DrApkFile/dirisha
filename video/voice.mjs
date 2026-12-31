// AI voiceover for the demo: one audio file per voiceover paragraph, spoken by Groq's Orpheus voice.
// Orpheus takes at most 200 characters a request, so each paragraph is spoken sentence by sentence and joined.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
// Engine: "piper" (free, open-source, runs on the build machine, LJSpeech voice, public-domain recordings)
// or "groq" (Orpheus; needs the account owner to accept Groq's terms for that model first).
const ENGINE = process.env.VO_ENGINE || "piper";
const key = (process.env.GROQ_API_KEY || "").trim();
if (ENGINE === "groq" && !key) throw new Error("GROQ_API_KEY is not set");
const VOICE = process.env.VO_VOICE || (ENGINE === "piper" ? "en_US-ljspeech-high" : "hannah");
const out = "video/out";
mkdirSync(out, { recursive: true });
const paras = readFileSync("video/VOICEOVER.md", "utf8").split("\n\n").map((p) => p.trim()).filter(Boolean);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function pieces(p) {
  const sentences = p.match(/[^.?!]+[.?!]+["”]?/g) ?? [p];
  const outp = [];
  for (const s0 of sentences) {
    let s = s0.trim();
    while (s.length > 195) { const cut = s.lastIndexOf(",", 190) > 60 ? s.lastIndexOf(",", 190) + 1 : s.lastIndexOf(" ", 190); outp.push(s.slice(0, cut).trim()); s = s.slice(cut).trim(); }
    if (s) outp.push(s);
  }
  return outp;
}
async function speak(text, file) {
  if (ENGINE === "piper") {
    execFileSync("piper", ["--model", `video/voices/${VOICE}.onnx`, "--output_file", file, "--length_scale", "1.02", "--sentence_silence", "0.18"], { input: text });
    return;
  }
  for (let a = 0; a < 6; a++) {
    const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "canopylabs/orpheus-v1-english", input: text, voice: VOICE, response_format: "wav" }),
      signal: AbortSignal.timeout(60_000),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e), headers: new Headers() }));
    if (res.ok) { writeFileSync(file, Buffer.from(await res.arrayBuffer())); return; }
    const wait = Number(res.headers.get("retry-after") || 0) * 1000 || 5000 * (a + 1);
    console.log("retry", res.status, (await res.text()).slice(0, 160));
    await sleep(Math.min(wait, 60_000));
  }
  throw new Error(`could not voice: ${text.slice(0, 40)}`);
}
const lengths = [];
for (const [i, p] of paras.entries()) {
  const files = [];
  for (const [j, t] of (ENGINE === "piper" ? [p] : pieces(p)).entries()) {
    const f = `${out}/vo_${i}_${j}.wav`;
    await speak(t, f);
    files.push(f);
    if (ENGINE !== "piper") await sleep(1500);
  }
  // Join the sentences with a short breath between them, at one sample rate.
  const inputs = files.flatMap((f) => ["-i", f]);
  const chain = files.map((_, k) => `[${k}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur=0.22[a${k}]`).join(";") + ";" + files.map((_, k) => `[a${k}]`).join("") + `concat=n=${files.length}:v=0:a=1[out]`;
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", chain, "-map", "[out]", `${out}/vo_${i}.wav`]);
  const len = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", `${out}/vo_${i}.wav`]).toString().trim());
  lengths.push(len);
  console.log("voiced", i, len.toFixed(2), "s");
}
writeFileSync(`${out}/vo.json`, JSON.stringify({ voice: VOICE, lengths }));
