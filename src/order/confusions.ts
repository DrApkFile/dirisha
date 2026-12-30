import learned from "./confusions.json";

/**
 * IRIS 5 mixes up some signs in a repeatable way: TWO comes back as "see" (both use the V handshape),
 * ONE as "for". The table is learned from tuning data only (scripts/learn-confusions.ts) and rewrites
 * only words that mean nothing on the menu. Every ticket is still signed back to the driver.
 */
interface Rule { heard: string; means: string }
const RULES = new Map<string, string>((learned as { rules: Rule[] }).rules.map((r) => [r.heard, r.means]));
const sing = (w: string) => (w.endsWith("ies") && w.length > 4 ? w.slice(0, -3) + "y" : w.endsWith("s") && !w.endsWith("ss") && w.length > 3 ? w.slice(0, -1) : w);
const NUMBERS = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "a", "an"]);

export function correctTranscript(text: string): { text: string; changes: { from: string; to: string }[] } {
  const changes: { from: string; to: string }[] = [];
  const out = text.replace(/[A-Za-z’']+/g, (word) => {
    const lower = word.toLowerCase().replace(/[’']/g, "");
    const means = RULES.get(sing(lower));
    if (!means) return word;
    // Keep a plural a plural, so "saturdays" becomes "milkshakes" and Dirisha still asks how many.
    const plural = sing(lower) !== lower && !NUMBERS.has(means) && !means.endsWith("s");
    const to = plural ? `${means}s` : means;
    changes.push({ from: word, to });
    return to;
  });
  return { text: out, changes };
}
