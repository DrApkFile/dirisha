import { fail, handler, str } from "./_lib/http.js";
import { call } from "./_lib/signspeak.js";

/** Starts an avatar video of the crew's reply, for the no-camera demo path. */
export default handler(["POST"], async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const text = str(body.text, 600);
  if (!text) return fail(res, 400, "invalid_parameter", "text must be 1 to 600 characters");
  const job = await call<{ id: string; status: string }>("/sign/generations", {
    body: { model: "slg.3.md", input: { text }, avatar: "v2-subject-2", background: "solid", background_color: "#0F172A" },
    idempotencyKey: crypto.randomUUID(),
  });
  res.status(202).json({ id: job.id, status: job.status });
});
