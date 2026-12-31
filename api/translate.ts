import { fail, handler, str } from "./_lib/http.js";
import { allow, sameSite } from "./_lib/guard.js";
import { call } from "./_lib/signspeak.js";
import { spend, stableKey } from "./_lib/budget.js";

// Vercel refuses request bodies over 4.5 MB, so keep the clip comfortably under that.
const MAX_BASE64 = 4 * 1024 * 1024;

/** Starts an Iris 5 translation of a short clip sent inline. Returns the job id to poll. */
export default handler(["POST"], async (req, res) => {
  if (!sameSite(req)) return fail(res, 403, "forbidden", "Calls from other websites are not allowed");
  if (!allow(req, "translate", 18, 10 * 60_000)) return fail(res, 429, "rate_limited", "Too many requests from this address. Try again in a few minutes.");
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = typeof body.data === "string" && body.data.length <= MAX_BASE64 ? body.data : null;
  const mime = str(body.mimeType, 40) ?? "video/mp4";
  if (!data || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 2000))) return fail(res, 400, "invalid_parameter", "data must be a base64 video under 3 MB");
  if (!/^video\/(mp4|webm|quicktime)$/.test(mime)) return fail(res, 400, "invalid_parameter", "mimeType must be video/mp4, video/webm or video/quicktime");
  const budget = await spend("read");
  if (!budget.ok) return fail(res, 429, "daily_limit", budget.reason);
  // The same clip always gets the same key, so reading a sample again is a free replay of the earlier job.
  const job = await call<{ id: string; status: string }>("/sign/translations", {
    body: { model: "iris.5.glance", input: { data, mime_type: mime } },
    idempotencyKey: stableKey("translation", mime, data),
  });
  res.status(202).json({ id: job.id, status: job.status });
});
