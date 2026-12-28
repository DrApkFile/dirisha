import { fail, handler } from "./_lib/http.js";
import { call } from "./_lib/signspeak.js";

interface Generation {
  id: string;
  status: string;
  output?: { url?: string; duration_sec?: number };
  error?: { code: string; message: string };
}

/** Polls one avatar video. The download link is short-lived, so the page plays it straight away. */
export default handler(["GET"], async (req, res) => {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!/^[a-z]+_[A-Za-z0-9_-]{1,100}$/.test(id)) return fail(res, 400, "invalid_parameter", "id is not a generation id");
  const g = await call<Generation>(`/sign/generations/${id}`);
  res.status(200).json({ id: g.id, status: g.status, url: g.output?.url ?? null, seconds: g.output?.duration_sec ?? null, error: g.error ?? null });
});
