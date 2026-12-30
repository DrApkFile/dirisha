import { fail, handler, str } from "./_lib/http.js";
import { call } from "./_lib/signspeak.js";
import { allow, sameSite } from "./_lib/guard.js";

/** The crew marks a recognized phrase wrong and types what the driver meant. Sign-Speak gets the correction. */
export default handler(["POST"], async (req, res) => {
  if (!sameSite(req)) return fail(res, 403, "forbidden", "Calls from other websites are not allowed");
  if (!allow(req, "feedback", 20, 10 * 60_000)) return fail(res, 429, "rate_limited", "Too many requests from this address. Try again in a few minutes.");
  const body = (req.body ?? {}) as Record<string, unknown>;
  const segmentId = str(body.segmentId, 100);
  const correction = str(body.correction, 500);
  if (!segmentId || !/^seg_[A-Za-z0-9_-]+$/.test(segmentId)) return fail(res, 400, "invalid_parameter", "segmentId must be a seg_ id");
  const out = await call<unknown>("/feedback", {
    body: { segment_id: segmentId, rating: "bad", ...(correction ? { correction } : {}), comment: "Corrected by drive-thru crew in Dirisha" },
  });
  res.status(200).json({ ok: true, feedback: out });
});
