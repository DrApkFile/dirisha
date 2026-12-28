// The server events Dirisha reads from the Sign-Speak data channel. Anything else is ignored.
export interface Segment {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export type ServerEvent =
  | { type: "session.created" }
  | { type: "session.waiting"; queue_position: number | null }
  | { type: "session.admitted" }
  | { type: "session.ended"; reason: string }
  | { type: "sign_activity_detection.activity"; state: "signing" | "idle" }
  | { type: "slr.started" }
  | { type: "slr.stopped" }
  | { type: "slr.transcript.delta"; item_id: string; text: string }
  | { type: "slr.transcript.done"; item_id: string; text: string; segments: readonly Segment[]; confidence?: number }
  | { type: "slg.render.started"; item_id: string; text?: string }
  | { type: "slg.render.done"; item_id: string; status?: string }
  | { type: "usage.update"; usage: { input_seconds: number } }
  | { type: "error"; error: { code: string; message: string }; fatal?: boolean };

const KNOWN = new Set([
  "session.created", "session.waiting", "session.admitted", "session.ended", "sign_activity_detection.activity",
  "slr.started", "slr.stopped", "slr.transcript.delta", "slr.transcript.done", "slg.render.started", "slg.render.done",
  "usage.update", "error",
]);

/** Reads one data-channel message. Returns null for anything not well formed or not used here. */
export function readEvent(raw: unknown): ServerEvent | null {
  if (typeof raw !== "string") return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null) return null;
  const e = v as Record<string, unknown>;
  if (typeof e.type !== "string" || !KNOWN.has(e.type)) return null;
  switch (e.type) {
    case "slr.transcript.delta":
      return typeof e.item_id === "string" && typeof e.text === "string" ? (e as unknown as ServerEvent) : null;
    case "slr.transcript.done": {
      if (typeof e.item_id !== "string" || typeof e.text !== "string" || !Array.isArray(e.segments)) return null;
      const segments = e.segments.filter(
        (s): s is Segment => typeof s === "object" && s !== null && typeof (s as Segment).id === "string" && typeof (s as Segment).text === "string",
      );
      return { type: "slr.transcript.done", item_id: e.item_id, text: e.text, segments, ...(typeof e.confidence === "number" ? { confidence: e.confidence } : {}) };
    }
    case "sign_activity_detection.activity":
      return e.state === "signing" || e.state === "idle" ? { type: e.type, state: e.state } : null;
    case "error": {
      const err = e.error as { code?: unknown; message?: unknown } | undefined;
      return typeof err?.code === "string"
        ? { type: "error", error: { code: err.code, message: typeof err.message === "string" ? err.message : "" }, fatal: e.fatal === true }
        : null;
    }
    default:
      return e as unknown as ServerEvent;
  }
}
