import type { VercelRequest } from "@vercel/node";

/**
 * Best-effort protection for the public demo's API credit. Each warm function instance keeps a small
 * per-address count; a fresh instance starts empty, so this slows abuse rather than stopping it.
 * Requests from another website are refused outright.
 */
const hits = new Map<string, number[]>();

export function sameSite(req: VercelRequest): boolean {
  const headers = req.headers ?? {};
  const origin = headers.origin;
  if (!origin) return true; // same-origin fetches from older browsers and server tools
  try {
    return new URL(origin).host === headers.host;
  } catch {
    return false;
  }
}

export function allow(req: VercelRequest, bucket: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const fwd = (req.headers ?? {})["x-forwarded-for"];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim() || "unknown";
  const k = `${bucket}:${ip}`;
  const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(k, recent); return false; }
  recent.push(now);
  hits.set(k, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

export function resetGuard(): void {
  hits.clear();
}
