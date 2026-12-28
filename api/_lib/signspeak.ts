// Server-side calls to Sign-Speak. The secret key stays here and never reaches a browser.
export const API = "https://api.sign-speak.com/v1";

export class SignSpeakError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null,
  ) {
    super(message);
  }
}

function key(): string {
  const k = (process.env.SIGN_SPEAK_API_KEY ?? "").trim();
  if (!k.startsWith("s8k_sk_")) throw new SignSpeakError(500, "server_not_configured", "SIGN_SPEAK_API_KEY is missing or is not a secret key", null);
  return k;
}

export async function call<T>(path: string, init: { method?: string; body?: unknown; beta?: string; idempotencyKey?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${key()}` };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.beta) headers["Sign-Speak-Beta"] = init.beta;
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(API + path, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers,
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new SignSpeakError(res.status, "bad_response", `Sign-Speak answered with something that is not JSON (${res.status})`, res.headers.get("request-id"));
  }
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new SignSpeakError(res.status, err?.code ?? "unknown_error", err?.message ?? `HTTP ${res.status}`, res.headers.get("request-id"));
  }
  return json as T;
}

/** The live session for one car at the window: recognition in, avatar out, hands-free start and stop. */
export function laneSession(avatar: string) {
  return {
    modalities: ["slr", "slg"],
    slr: {
      model: "iris.5.glance",
      interim: { model: "iris.5.glimpse", rate_hz: 3 },
      fps: 30,
      sign_activity_detection: { enabled: true, autotrigger: true },
    },
    slg: { avatar, background: "solid", background_color: "#0F172A", size: "480p" },
  };
}

export const LANE_BETA = "sign-activity-detection";

export interface ClientSecretResponse {
  client_secret: { value: string; expires_at: number };
  ice_servers: unknown[];
  session: unknown;
}
