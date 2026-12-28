import { handler, str } from "./_lib/http.js";
import { call, laneSession, LANE_BETA, type ClientSecretResponse } from "./_lib/signspeak.js";

const AVATARS = new Set(["v2-subject-1", "v2-subject-2", "v2-subject-3"]);

/** Mints a one-call client secret for the drive-thru lane. The browser never sees the secret key. */
export default handler(["POST"], async (req, res) => {
  const body = (req.body ?? {}) as { avatar?: unknown };
  const asked = str(body.avatar, 40);
  const avatar = asked && AVATARS.has(asked) ? asked : "v2-subject-2";
  const out = await call<ClientSecretResponse>("/realtime/client_secrets", {
    body: { session: laneSession(avatar), expires_after_seconds: 120 },
    beta: LANE_BETA,
  });
  res.status(200).json({ clientSecret: out.client_secret.value, expiresAt: out.client_secret.expires_at, iceServers: out.ice_servers });
});
