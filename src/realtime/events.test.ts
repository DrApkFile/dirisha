import { describe, expect, it } from "vitest";
import { readEvent } from "./events";

describe("readEvent only trusts well-formed server events", () => {
  it("reads a final transcript with its segments", () => {
    const e = readEvent(JSON.stringify({ type: "slr.transcript.done", item_id: "item_1", text: "two burgers", segments: [{ id: "seg_1", start: 0, end: 1, text: "two burgers" }], confidence: 0.7 }));
    expect(e).toEqual({ type: "slr.transcript.done", item_id: "item_1", text: "two burgers", segments: [{ id: "seg_1", start: 0, end: 1, text: "two burgers" }], confidence: 0.7 });
  });
  it("drops segments that are not objects with an id and text", () => {
    const e = readEvent(JSON.stringify({ type: "slr.transcript.done", item_id: "i", text: "x", segments: [null, 3, { id: 5 }, { id: "seg_2", text: "ok", start: 0, end: 1 }] }));
    expect(e && e.type === "slr.transcript.done" ? e.segments.map((s) => s.id) : null).toEqual(["seg_2"]);
  });
  it("ignores unknown types, bad JSON and non-strings", () => {
    expect(readEvent(JSON.stringify({ type: "something.else" }))).toBeNull();
    expect(readEvent("{not json")).toBeNull();
    expect(readEvent(42)).toBeNull();
    expect(readEvent(JSON.stringify({ type: "slr.transcript.delta", item_id: 1, text: "x" }))).toBeNull();
  });
  it("reads fatal errors", () => {
    expect(readEvent(JSON.stringify({ type: "error", error: { code: "quota_exceeded", message: "out" }, fatal: true }))).toEqual({ type: "error", error: { code: "quota_exceeded", message: "out" }, fatal: true });
  });
  it("only accepts the two activity states", () => {
    expect(readEvent(JSON.stringify({ type: "sign_activity_detection.activity", state: "dancing" }))).toBeNull();
  });
});
