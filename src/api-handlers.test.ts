import { afterEach, describe, expect, it, vi } from "vitest";
import clientSecret from "../api/client-secret";
import feedback from "../api/feedback";
import translate from "../api/translate";
import translation from "../api/translation";

type Res = { statusCode: number; body: unknown; status(c: number): Res; json(b: unknown): Res };
const res = (): Res => {
  const r: Res = { statusCode: 0, body: null, status(c) { r.statusCode = c; return r; }, json(b) { r.body = b; return r; } };
  return r;
};
const req = (method: string, body: unknown = {}, query: Record<string, string> = {}) => ({ method, body, query }) as never;

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.SIGN_SPEAK_API_KEY;
});

describe("server functions keep the key server-side and check their input", () => {
  it("refuses to run without a secret key configured", async () => {
    const r = res();
    await clientSecret(req("POST"), r as never);
    expect(r.statusCode).toBe(500);
    expect(JSON.stringify(r.body)).toMatch(/server_not_configured/);
  });

  it("mints a client secret with hands-free detection on and returns only what the browser needs", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test";
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const sent = JSON.parse(String(init.body));
      expect(new Headers(init.headers).get("sign-speak-beta")).toBe("sign-activity-detection");
      expect(sent.session.slr.sign_activity_detection).toEqual({ enabled: true, autotrigger: true });
      expect(sent.session.modalities).toEqual(["slr", "slg"]);
      return new Response(JSON.stringify({ client_secret: { value: "s8k_cs_abc", expires_at: 1 }, ice_servers: [], session: {} }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const r = res();
    await clientSecret(req("POST", { avatar: "not-an-avatar" }), r as never);
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({ clientSecret: "s8k_cs_abc", expiresAt: 1, iceServers: [] });
    expect(JSON.stringify(r.body)).not.toContain("s8k_sk_");
  });

  it("rejects the wrong method", async () => {
    const r = res();
    await feedback(req("GET"), r as never);
    expect(r.statusCode).toBe(405);
  });

  it("only sends feedback for a real segment id, with the documented rating", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test";
    const r1 = res();
    await feedback(req("POST", { segmentId: "../../admin" }), r1 as never);
    expect(r1.statusCode).toBe(400);
    const fetchMock = vi.fn(async (_u: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body))).toMatchObject({ segment_id: "seg_1", rating: "bad", correction: "two burgers" });
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const r2 = res();
    await feedback(req("POST", { segmentId: "seg_1", correction: "two burgers" }), r2 as never);
    expect(r2.statusCode).toBe(200);
  });

  it("refuses clips that aren't base64 video", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test";
    const r = res();
    await translate(req("POST", { data: "<script>", mimeType: "video/mp4" }), r as never);
    expect(r.statusCode).toBe(400);
    const r2 = res();
    await translate(req("POST", { data: "AAAA", mimeType: "text/html" }), r2 as never);
    expect(r2.statusCode).toBe(400);
  });

  it("only polls translation ids that look like Sign-Speak's", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test";
    const r = res();
    await translation(req("GET", undefined, { id: "../usage" }), r as never);
    expect(r.statusCode).toBe(400);
  });

  it("passes Sign-Speak's error code through without leaking the key", async () => {
    process.env.SIGN_SPEAK_API_KEY = "s8k_sk_test";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "insufficient_credits", message: "No credits" } }), { status: 402 })));
    const r = res();
    await clientSecret(req("POST"), r as never);
    expect(r.statusCode).toBe(402);
    expect(JSON.stringify(r.body)).toContain("insufficient_credits");
    expect(JSON.stringify(r.body)).not.toContain("s8k_sk_test");
  });
});
