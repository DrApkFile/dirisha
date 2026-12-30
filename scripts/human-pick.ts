// Adds the reading the site would keep (src/order/select.ts, same rule as the live site) to a human-signer run,
// as "iris.5.glance@pick", so scripts/human-score.py can score it next to each single reading.
// Usage: npx tsx scripts/human-pick.ts eval/runs/human-three.jsonl > eval/runs/human-three-pick.jsonl
import { readFileSync } from "node:fs";
import { selectTranscript } from "../src/order/select";
const KEYS = ["iris.5.glance", "iris.5.glance@pad", "iris.5.glance@padslow"];
for (const line of readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean)) {
  const row = JSON.parse(line);
  const reads = KEYS.map((k) => row[k]).filter((r) => r?.status === "completed" && typeof r.text === "string");
  if (reads.length === KEYS.length) {
    const s = selectTranscript(reads.map((r, i) => ({ model: KEYS[i]!, text: r.text, confidence: r.confidence ?? null })));
    row["iris.5.glance@pick"] = row[s.chosen.model];
  }
  console.log(JSON.stringify(row));
}
