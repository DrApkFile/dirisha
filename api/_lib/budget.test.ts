import { afterEach, describe, expect, it, vi } from "vitest";
import { resetBudget, spend, stableKey } from "./budget";

const NOON = Date.UTC(2027, 0, 2, 12, 0, 0);
const midnight = Date.UTC(2027, 0, 2) / 1000;

function usageReturns(credits: number) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [{ start_time: midnight, credits }] }), { status: 200 })));
}

describe("daily credit cap", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); resetBudget(); });

  it("lets paid work start while today's usage is under the cap", async () => {
    vi.stubEnv("SIGN_SPEAK_API_KEY", "s8k_sk_test"); vi.stubEnv("DAILY_CREDIT_CAP", "30");
    usageReturns(5);
    expect((await spend("read", NOON)).ok).toBe(true);
  });

  it("refuses with a plain message once the cap is reached", async () => {
    vi.stubEnv("SIGN_SPEAK_API_KEY", "s8k_sk_test"); vi.stubEnv("DAILY_CREDIT_CAP", "30");
    usageReturns(29.99);
    const v = await spend("reply", NOON);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toMatch(/sample orders still work/);
  });

  it("falls back to its own tally when the usage report can't be read", async () => {
    vi.stubEnv("SIGN_SPEAK_API_KEY", "s8k_sk_test"); vi.stubEnv("DAILY_CREDIT_CAP", "0.07");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "api_error", message: "down" } }), { status: 500 })));
    expect((await spend("read", NOON)).ok).toBe(true);
    expect((await spend("read", NOON)).ok).toBe(true);
    expect((await spend("read", NOON)).ok).toBe(false);
  });

  it("gives the same request body the same key, so Sign-Speak replays it", () => {
    expect(stableKey("generation", "hi")).toBe(stableKey("generation", "hi"));
    expect(stableKey("generation", "hi")).not.toBe(stableKey("generation", "hello"));
  });
});
