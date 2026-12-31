// Fingerspelling fallback. When Dirisha can't place an item, the driver can spell it letter by letter.
// IRIS 5 returns the letters loosely ("Mykshake", "WAT EU", "Coffe"), so Dirisha matches the letters only
// against the menu's own names, like a game that only accepts the few signs it asked for. A match is shown
// to the driver to confirm; no match means the crew asks again.
import { MENU } from "./menu";

const letters = (t: string) => t.toUpperCase().replace(/[^A-Z]/g, "");

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length]![b.length]!;
}

/** How alike two letter strings are, 0 to 1. A spelling cut short counts as long as its start fits. */
export function likeness(heard: string, target: string): number {
  if (!heard || !target) return 0;
  const whole = 1 - distance(heard, target) / Math.max(heard.length, target.length);
  const start = heard.length >= 3 && heard.length < target.length ? 1 - distance(heard, target.slice(0, heard.length)) / heard.length - 0.15 : 0;
  return Math.max(whole, start);
}

export interface SpellMatch { readonly itemId: string; readonly name: string; readonly score: number; readonly heard: string }

const MIN_SCORE = 0.6;
const MIN_MARGIN = 0.12;

/** Matches what IRIS 5 read for a fingerspelled word to one menu item, or null when it isn't clear. */
export function matchSpelled(reading: string): SpellMatch | null {
  // IRIS 5 sometimes splits the letters into words ("WAT EU"); try the whole run and each word.
  const words = reading.split(/\s+/).map(letters).filter((w) => w.length >= 2);
  const tries = [...new Set([letters(reading), ...words, ...(words.length >= 2 ? [words[0]! + words[1]!] : [])])].filter(Boolean);
  const best = MENU.map((m) => {
    const names = [m.name.replace(/ \(\d+\)$/, ""), ...m.aliases].map(letters);
    let score = 0, heard = "";
    for (const t of tries) for (const n of names) { const s = likeness(t, n); if (s > score) { score = s; heard = t; } }
    return { itemId: m.id, name: m.name, score, heard };
  }).sort((a, b) => b.score - a.score);
  const [top, next] = best;
  if (!top || top.score < MIN_SCORE || (next && top.score - next.score < MIN_MARGIN)) return null;
  return top;
}
