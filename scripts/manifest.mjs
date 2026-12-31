// Fingerprints every result file the README quotes: git commit, SHA-256 of each run file and of each frozen clip set.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const commit = execSync("git rev-parse HEAD").toString().trim();
const runs = {};
for (const f of (await readdir("eval/runs")).sort()) runs[f] = sha(await readFile(`eval/runs/${f}`));
const sets = {};
for (const f of ["eval/orders.json", "eval/dev-orders.json", "eval/fresh-orders.json", "eval/fresh2-orders.json", "eval/fresh3-orders.json", "eval/bank-orders.json", "public/samples/outputs.json"]) sets[f] = sha(await readFile(f));
let clips = null;
try { clips = execSync("git ls-tree -r origin/eval-clips --format='%(objectname) %(path)' 2>/dev/null || true").toString().trim(); } catch {}
await writeFile("eval/MANIFEST.json", JSON.stringify({ written_at: new Date().toISOString(), git_commit: commit, inputs: sets, run_files: runs, clip_set_tree: clips ? sha(clips) : "fetch eval-clips to fill" }, null, 2) + "\n");
console.log("manifest written for", Object.keys(runs).length, "run files");
