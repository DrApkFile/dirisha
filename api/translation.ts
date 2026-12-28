import { fail, handler } from "./_lib/http.js";
import { call } from "./_lib/signspeak.js";

interface Translation {
  id: string;
  status: string;
  text?: string;
  segments?: { id: string; start: number; end: number; text: string }[];
  error?: { code: string; message: string };
}

/** Polls one translation this server started. */
export default handler(["GET"], async (req, res) => {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!/^slrtx_[A-Za-z0-9_-]{1,100}$/.test(id)) return fail(res, 400, "invalid_parameter", "id must be a slrtx_ id");
  const t = await call<Translation>(`/sign/translations/${id}`);
  res.status(200).json({ id: t.id, status: t.status, text: t.text ?? null, segments: t.segments ?? [], error: t.error ?? null });
});
