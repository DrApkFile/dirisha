import { fail, handler, str } from "./_lib/http.js";
import { call } from "./_lib/signspeak.js";

const MAX_BASE64 = 8 * 1024 * 1024;

/** Starts an Iris 5 translation of a short clip sent inline. Returns the job id to poll. */
export default handler(["POST"], async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = typeof body.data === "string" && body.data.length <= MAX_BASE64 ? body.data : null;
  const mime = str(body.mimeType, 40) ?? "video/mp4";
  if (!data || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 2000))) return fail(res, 400, "invalid_parameter", "data must be a base64 video under 6 MB");
  if (!/^video\/(mp4|webm|quicktime)$/.test(mime)) return fail(res, 400, "invalid_parameter", "mimeType must be video/mp4, video/webm or video/quicktime");
  const job = await call<{ id: string; status: string }>("/sign/translations", {
    body: { model: "iris.5.glance", input: { data, mime_type: mime }, hint: "A customer ordering food at a drive-thru" },
    idempotencyKey: crypto.randomUUID(),
  });
  res.status(202).json({ id: job.id, status: job.status });
});
