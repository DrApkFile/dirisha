import { fail, handler, str } from "./_lib/http.js";
import { allow, sameSite } from "./_lib/guard.js";
import { call } from "./_lib/signspeak.js";
import { spend, stableKey } from "./_lib/budget.js";

/** Starts an avatar video of the crew's reply, for the no-camera demo path. */
export default handler(["POST"], async (req, res) => {
  if (!sameSite(req)) return fail(res, 403, "forbidden", "Calls from other websites are not allowed");
  if (!allow(req, "generate", 15, 10 * 60_000)) return fail(res, 429, "rate_limited", "Too many requests from this address. Try again in a few minutes.");
  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = str(body.text, 500);
  if (!text) return fail(res, 400, "invalid_parameter", "text must be 1 to 500 characters");
  const body2 = { model: "slg.3.md", input: { text }, avatar: "v2-subject-2", background: "solid", background_color: "#0F172A" };
  const budget = await spend("reply");
  if (!budget.ok) return fail(res, 429, "daily_limit", budget.reason);
  // Same words, same avatar: Sign-Speak replays the earlier video instead of making (and billing) a new one.
  const job = await call<{ id: string; status: string }>("/sign/generations", {
    body: body2,
    idempotencyKey: stableKey("generation", JSON.stringify(body2)),
  });
  res.status(202).json({ id: job.id, status: job.status });
});
