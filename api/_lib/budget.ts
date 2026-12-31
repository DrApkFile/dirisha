import { createHash } from "node:crypto";
import { call, SignSpeakError } from "./signspeak.js";

/**
 * A shared daily spending cap for the public demo. Sign-Speak's own usage report is the one counter every
 * function instance can see, so the site asks it (at most once a minute per instance) how many credits the key
 * has used since midnight UTC, and stops starting new paid work once today's cap is reached. If the report
 * can't be read, a per-instance tally of the work this instance started is used instead, so a broken report
 * never opens the tap fully.
 *
 * DAILY_CREDIT_CAP is in Sign-Speak credits (about $0.25 each on this account, measured Dec 31). The default,
 * 30 credits a day, is about $7.60, so five judging days fit inside $40.
 */
const CHECK_EVERY_MS = 60_000;
// Rough credits per call of each kind, measured from this key's usage report on Dec 31.
export const COST = { read: 0.032, reply: 0.062, call: 0.4 } as const;

let cached: { day: number; used: number; at: number } | null = null;
let localDay = -1;
let localUsed = 0;

export function capCredits(): number {
  const n = Number(process.env.DAILY_CREDIT_CAP ?? "30");
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

function utcMidnight(now: number): number {
  const d = new Date(now);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
}

async function usedToday(now: number): Promise<number | null> {
  const day = utcMidnight(now);
  if (cached && cached.day === day && now - cached.at < CHECK_EVERY_MS) return cached.used;
  try {
    const report = await call<{ data?: { start_time?: number; credits?: number }[] }>(`/usage?start_time=${day}`);
    const used = (report.data ?? []).filter((r) => (r.start_time ?? day) >= day).reduce((s, r) => s + (r.credits ?? 0), 0);
    cached = { day, used, at: now };
    return used;
  } catch (e) {
    if (e instanceof SignSpeakError && e.status === 500 && e.code === "server_not_configured") throw e;
    return null;
  }
}

export type BudgetVerdict = { ok: true } | { ok: false; reason: string };

/** Asks whether one more piece of paid work fits in today's cap, and counts it if it does. */
export async function spend(kind: keyof typeof COST, now = Date.now()): Promise<BudgetVerdict> {
  const day = utcMidnight(now);
  if (localDay !== day) { localDay = day; localUsed = 0; }
  const cap = capCredits();
  const reported = await usedToday(now);
  const used = Math.max(reported ?? 0, localUsed);
  if (used + COST[kind] > cap) {
    return { ok: false, reason: "Today's free demo allowance is used up. The sample orders still work. The live camera and new signed replies come back at midnight UTC." };
  }
  localUsed += COST[kind];
  if (cached && cached.day === day) cached.used += COST[kind];
  return { ok: true };
}

/** The same request body always gets the same key, so Sign-Speak hands back the earlier job instead of charging again. */
export function stableKey(...parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex").slice(0, 64);
}

export function resetBudget(): void {
  cached = null; localDay = -1; localUsed = 0;
}
