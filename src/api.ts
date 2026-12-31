// Small typed wrappers for the server functions. Every response is checked before use.
export interface TranslationResult {
  status: string;
  text: string | null;
  segments: { id: string; start: number; end: number; text: string }[];
  error: { code: string; message: string } | null;
}

async function json<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: { code: string; message: string } | null };
  if (!res.ok) {
    const e = body.error;
    // Limits that protect the demo's credit get their plain message; anything else keeps its code for the crew.
    if (e && (e.code === "daily_limit" || e.code === "rate_limited")) throw new Error(e.message);
    throw new Error(e ? `${e.code}: ${e.message}` : `HTTP ${res.status}`);
  }
  return body;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function translateClip(blob: Blob): Promise<TranslationResult> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  const started = await json<{ id: string }>(
    await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: btoa(bin), mimeType: blob.type || "video/mp4" }) }),
  );
  for (let i = 0; i < 90; i++) {
    const t = await json<TranslationResult>(await fetch(`/api/translation?id=${encodeURIComponent(started.id)}`));
    if (t.status === "completed" || t.status === "failed" || t.status === "canceled") return t;
    await sleep(1500);
  }
  throw new Error("Sign-Speak took too long to read the clip");
}

export interface PrerenderedReplies { readonly avatar: string; readonly replies: Record<string, string> }

/** Replies the samples and quick buttons always use were signed once ahead of time, so pressing them costs nothing. */
export function prerenderedUrl(manifest: PrerenderedReplies | null, text: string): string | null {
  if (!manifest) return null;
  const file = manifest.replies[text.trim()];
  return typeof file === "string" && /^\/samples\/replies\/[a-f0-9]{16}\.mp4$/.test(file) ? file : null;
}

export async function signReply(text: string): Promise<string> {
  const started = await json<{ id: string }>(await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }));
  for (let i = 0; i < 90; i++) {
    const g = await json<{ status: string; url: string | null; error: { message: string } | null }>(await fetch(`/api/generation?id=${encodeURIComponent(started.id)}`));
    if (g.status === "completed" && g.url) return g.url;
    if (g.status === "failed" || g.status === "canceled") throw new Error(g.error?.message ?? `avatar ${g.status}`);
    await sleep(1500);
  }
  throw new Error("The avatar took too long");
}

export async function sendCorrection(segmentId: string, correction: string): Promise<void> {
  await json(await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ segmentId, correction }) }));
}
