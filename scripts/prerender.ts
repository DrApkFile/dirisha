// Signs, once, every reply a judge meets on the no-camera path (each sample's read-back, the questions it asks,
// the read-back after the obvious fix, and the quick replies), and saves the videos as static files. The site
// plays these instead of asking Sign-Speak again, so the sample path costs nothing during judging.
// Run in GitHub Actions (the key is only there). Cost: about 0.062 credits per new reply; replies already saved
// are skipped, and Sign-Speak replays any reply it has made before under the same key.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { correctTranscript } from "../src/order/confusions";
import { answerQuantity, answerSize, askFor, parseOrder, readBack, type ParsedOrder } from "../src/order/parse";
import { QUICK_REPLIES, SAMPLES } from "../src/samples";
import { matchSpelled } from "../src/order/spell";
import { MENU } from "../src/order/menu";

const API = "https://api.sign-speak.com/v1";
const KEY = (process.env.SIGN_SPEAK_API_KEY ?? "").trim();
const DRY = process.env.DRY === "1";
const AVATAR = "v2-subject-2";
const OUT = "public/samples/replies";
const MANIFEST = "public/samples/replies.json";

function texts(): string[] {
  const rec = JSON.parse(readFileSync("public/samples/outputs.json", "utf8")) as { samples: Record<string, { status: string; text: string | null }> };
  const out = new Set<string>(QUICK_REPLIES);
  const addOrder = (o: ParsedOrder) => {
    if (o.lines.length || o.questions.length) out.add(readBack(o));
    o.questions.forEach((q, i) => {
      out.add(askFor(q));
      if (q.kind === "needs_size") for (const sz of ["small", "medium", "large"] as const) out.add(readBack(answerSize(o, i, sz)));
      if (q.kind === "needs_quantity") for (const n of [1, 2, 3]) out.add(readBack(answerQuantity(o, i, n)));
    });
  };
  for (const s of SAMPLES) {
    if (s.spell) {
      const r = rec.samples[s.id];
      const m = r?.text ? matchSpelled(r.text) : null;
      const item = m ? MENU.find((x) => x.id === m.itemId) : null;
      if (item) addOrder(parseOrder(`one ${item.aliases[0]}`));
      continue;
    }
    for (const v of ["", "-pad", "-padslow"]) {
      const r = rec.samples[`${s.id}${v}`];
      if (r?.status !== "completed" || !r.text) continue;
      addOrder(parseOrder(correctTranscript(r.text).text));
      addOrder(parseOrder(r.text));
    }
    addOrder(parseOrder(s.script));
  }
  return [...out].map((t) => t.trim()).filter((t) => t.length > 0 && t.length <= 500);
}

const id = (t: string) => createHash("sha256").update(`${AVATAR}\u0000${t}`).digest("hex").slice(0, 16);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const body = (await res.json()) as T & { error?: { code: string; message: string } };
  if (!res.ok) throw new Error(`${res.status} ${body.error?.code}: ${body.error?.message}`);
  return body;
}

async function render(text: string): Promise<Buffer> {
  const body = { model: "slg.3.md", input: { text }, avatar: AVATAR, background: "solid", background_color: "#0F172A" };
  const key = createHash("sha256").update(["generation", JSON.stringify(body)].join("\u0000")).digest("hex").slice(0, 64);
  const job = await api<{ id: string }>("/sign/generations", { method: "POST", body: JSON.stringify(body), headers: { "Idempotency-Key": key } });
  for (let i = 0; i < 120; i++) {
    const g = await api<{ status: string; output: { url: string } | null; error: { message: string } | null }>(`/sign/generations/${job.id}`);
    if (g.status === "completed" && g.output?.url) {
      const r = await fetch(g.output.url);
      if (!r.ok) throw new Error(`download ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    }
    if (g.status === "failed" || g.status === "canceled") throw new Error(g.error?.message ?? g.status);
    await sleep(2000);
  }
  throw new Error("timed out");
}

const list = texts();
const manifest: { avatar: string; replies: Record<string, string> } = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { avatar: AVATAR, replies: {} };
const todo = list.filter((t) => !existsSync(`${OUT}/${id(t)}.mp4`));
console.log(JSON.stringify({ replies: list.length, new: todo.length, estCredits: +(todo.length * 0.062).toFixed(2) }));
if (DRY) { todo.forEach((t) => console.log("  " + t)); process.exit(0); }
if (!KEY.startsWith("s8k_sk_")) throw new Error("SIGN_SPEAK_API_KEY missing");
mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const t of todo) {
  try {
    writeFileSync(`${OUT}/${id(t)}.mp4`, await render(t));
    console.log("saved", id(t), t);
  } catch (e) {
    failed++;
    console.log("FAILED", t, String((e as Error).message));
  }
}
for (const t of list) if (existsSync(`${OUT}/${id(t)}.mp4`)) manifest.replies[t] = `/samples/replies/${id(t)}.mp4`;
manifest.avatar = AVATAR;
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ saved: Object.keys(manifest.replies).length, failed }));
