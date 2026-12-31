import { fail, handler, str } from "./_lib/http.js";
import { allow, sameSite } from "./_lib/guard.js";
import { spend } from "./_lib/budget.js";
import { call, laneSession, LANE_BETA, type ClientSecretResponse } from "./_lib/signspeak.js";

const AVATARS = new Set(["v2-subject-1", "v2-subject-2", "v2-subject-3"]);

/** Mints a one-call client secret for the drive-thru lane. The browser never sees the secret key. */
export default handler(["POST"], async (req, res) => {
  if (!sameSite(req)) return fail(res, 403, "forbidden", "Calls from other websites are not allowed");
  if (!allow(req, "secret", 4, 10 * 60_000)) return fail(res, 429, "rate_limited", "Too many requests from this address. Try again in a few minutes.");
  const body = (req.body ?? {}) as { avatar?: unknown };
  const asked = str(body.avatar, 40);
  const avatar = asked && AVATARS.has(asked) ? asked : "v2-subject-2";
  const budget = await spend("call");
  if (!budget.ok) return fail(res, 429, "daily_limit", budget.reason);
  const out = await call<ClientSecretResponse>("/realtime/client_secrets", {
    body: { session: laneSession(avatar), expires_after_seconds: 120 },
    beta: LANE_BETA,
  });
  res.status(200).json({ clientSecret: out.client_secret.value, expiresAt: out.client_secret.expires_at, iceServers: out.ice_servers });
});
