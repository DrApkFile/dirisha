import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SignSpeakError } from "./signspeak.js";

export function fail(res: VercelResponse, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message } });
}

/** Runs a handler and turns every failure into one error shape the page can show. */
export function handler(methods: readonly string[], fn: (req: VercelRequest, res: VercelResponse) => Promise<void>) {
  return async (req: VercelRequest, res: VercelResponse): Promise<void> => {
    if (!methods.includes(req.method ?? "")) return fail(res, 405, "method_not_allowed", `Use ${methods.join(" or ")}`);
    try {
      await fn(req, res);
    } catch (e) {
      if (e instanceof SignSpeakError) {
        // Never echo upstream detail that might include our key; Sign-Speak's messages don't, but keep it short.
        return fail(res, e.code === "server_not_configured" ? 500 : e.status >= 500 ? 502 : e.status, e.code, e.message.slice(0, 300));
      }
      return fail(res, 500, "internal_error", "Something went wrong on our side");
    }
  };
}

export function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : null;
}
