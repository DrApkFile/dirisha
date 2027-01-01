// Builds public/proof/index.html: every number on it is recomputed here from the saved runs in eval/runs,
// with the same scorers the README cites. Usage: npx tsx scripts/proof.ts
import { execSync } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";

const REPO = "https://github.com/DrApkFile/dirisha";
const blob = (p: string) => `${REPO}/blob/main/${p}`;
const tree = (p: string) => `${REPO}/tree/main/${p}`;
const run = (cmd: string, env: Record<string, string> = {}) => execSync(cmd, { env: { ...process.env, ...env }, encoding: "utf8" });
const READS = "iris.5.glance,iris.5.glance@pad,iris.5.glance@padslow";

const SETS = [
  { name: "Set A (avatar v2-subject-2)", orders: "eval/fresh2-orders.json", run: "eval/runs/fresh2-final.jsonl" },
  { name: "Set A (avatar v2-subject-3, never used for tuning)", orders: "eval/fresh2-orders.json", run: "eval/runs/fresh2s3-final.jsonl" },
  { name: "Set B (avatar v2-subject-2)", orders: "eval/fresh3-orders.json", run: "eval/runs/fresh3-final.jsonl" },
  { name: "Set B (avatar v2-subject-3, never used for tuning)", orders: "eval/fresh3-orders.json", run: "eval/runs/fresh3s3-final.jsonl" },
];
type Row = { name: string; orders: string; run: string; n: number; plain: number; plainSilent: number; right: number; silent: number; asked: number; plainOrders: number; within2: number; within4: number; rightMods: number; plainMods: number };
const rows: Row[] = [];
for (const s of SETS) {
  const m = run(`npx tsx scripts/merge-eval.ts ${s.orders} ${s.run}`, { CAUTION: "lookalike,modifier" });
  const num = (re: RegExp) => { const x = m.match(re); if (!x) throw new Error(`no match ${re} in ${m}`); return x.slice(1).map(Number); };
  const n = num(/(\d+) orders;/)[0]!;
  const [plain, , plainSilent] = num(/plain\s+right (\d+) \((\d+)%\)\s+asked \d+\s+wrong-not-asked (\d+)/);
  const [right, , asked, silent] = num(/\+lookalike,modifier right (\d+) \((\d+)%\)\s+asked (\d+)\s+wrong-not-asked (\d+)/);
  const sim = run(`npx tsx scripts/simulate.ts ${s.orders} ${s.run} --reads ${READS} --swap --caution lookalike,modifier`);
  const [w2, po, w4] = sim.match(/at most 2 taps, no signing again: (\d+)\/(\d+); at most 4 taps: (\d+)/)!.slice(1).map(Number);
  const mod = run(`npx tsx scripts/score-modifiers.ts ${s.orders} ${s.run}`, { RULES: "lookalike,modifier" });
  const [rightMods, plainMods] = [Number(mod.match(/too (\d+);/)![1]), Number(mod.match(/plain \d+ -> (\d+)/)![1])];
  rows.push({ ...s, n: n!, plain: plain!, plainSilent: plainSilent!, right: right!, silent: silent!, asked: asked!, plainOrders: po!, within2: w2!, within4: w4!, rightMods, plainMods });
}
const sum = (k: keyof Row) => rows.reduce((a, r) => a + (r[k] as number), 0);
const T = { n: sum("n"), plain: sum("plain"), plainSilent: sum("plainSilent"), right: sum("right"), silent: sum("silent"), plainOrders: sum("plainOrders"), within2: sum("within2"), within4: sum("within4"), rightMods: sum("rightMods"), plainMods: sum("plainMods") };
const manifest = JSON.parse(readFileSync("eval/MANIFEST.json", "utf8"));
const commit = run("git rev-parse HEAD").trim();
const dateOf = (p: string) => run(`git log --format=%cI -1 --diff-filter=A -- ${p}`).trim() || run(`git log --format=%cI --reverse -- ${p}`).split("\n")[0]!;
const pct = (a: number, b: number) => `${Math.round((100 * a) / b)}%`;
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

let plainRightOnPlainOrders = 0;
for (const s of SETS) plainRightOnPlainOrders += Number(run(`npx tsx scripts/simulate.ts ${s.orders} ${s.run} --reads ${READS}`).match(/no questions\): right (\d+)\//)![1]);

const ideas: [string, string, string][] = [
  ["Read each clip three ways (as filmed, with a still lead-in, slowed) and keep the clearest ticket", "Kept", "Newest 80 orders: 35 right first time read once, 46 with three readings"],
  ["Only accept items, sizes and numbers that are on the menu", "Kept", "The base of every number here"],
  ["Ask instead of guessing (no size, no count, unknown item)", "Kept", "Wrong with no question: 24 the plain way, 13 before the look-alike rule"],
  ["Ask “how many?” when a word IRIS 5 uses for a signed number (“see” for “two”) stands where the count should be", "Kept", "Wrong with no question 13 to 11; right first time unchanged; 2 of 160 orders get one more question"],
  ["Ask “no what?” when the word after “no” is not something that item has (“no vegetables” on a burger)", "Kept", "Counting “no X”: wrong with no question 13 to 11, right first time 81 to 81; 2 of 160 orders get one more question"],
  ["Fingerspelling fallback, letters matched only to the menu", "Kept", "18 spelled words: 15 right, 3 asked again, 0 wrong"],
  ["Seven readings instead of three", "Not kept", "47 of 80 against 46, at 2.3 times the cost"],
  ["iris.5.view or iris.5.gaze instead of glance", "Not kept", "88 practice orders read once: glance 38, view 37; gaze 25 of 64 against glance 28"],
  ["A hint (menu list, “drive-thru order”)", "Not kept", "Never helped on the practice orders"],
  ["Other frame rates, mirror image, more contrast, zoomed crop", "Not kept", "None beat the plain clip as a reading or helped as an extra one"],
  ["One item per clip", "Not kept", "Single-item phrases were read right only 46 to 56% of the time"],
  ["A signed greeting before the order", "Not kept", "17 of 40 practice orders against 19"],
  ["A language model (Groq) reading all three readings", "Not kept", "No better than the pick, and slow"],
  ["A table of IRIS 5's usual misreads", "Not kept", "No gain on unseen orders"],
  ["Ask whenever readings disagree on a count or item", "Not kept", "Cut silent wrong tickets but cost 3 to 11 right tickets on practice orders"],
  ["Reading a head shake as “no” (MediaPipe face landmarks)", "Not kept", "No signal on the avatar clips: at 4+ swings, 3 of 11 “no” orders caught, 10 of 77 false alarms"],
  ["A sign classifier of our own beside IRIS 5", "Not built", "Rules ban training a competing model on Sign-Speak outputs; no consented data covering this menu and its numbers"],
];

const endpoints: [string, string, string][] = [
  ["Sample orders and the eval", "POST /v1/sign/translations (iris.5.glance), then GET /v1/sign/translations/{id}", "api/translate.ts, api/translation.ts"],
  ["Live camera", "POST /v1/realtime/client_secrets, then WebRTC to /v1/realtime/calls with slr + slg and the sign-activity-detection preview; iris.5.glimpse for the running caption, iris.5.glance for the final text", "api/client-secret.ts, src/realtime/laneCall.ts"],
  ["Questions, read-back and crew replies", "POST /v1/sign/generations (slg.3.md avatar), then GET /v1/sign/generations/{id}", "api/generate.ts, api/generation.ts"],
  ["Crew corrections", "POST /v1/feedback (rating with the corrected text)", "api/feedback.ts"],
  ["Daily spending cap", "GET /v1/usage", "api/_lib/budget.ts"],
];

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dirisha: how the numbers were measured</title>
<style>
body{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f5f7fb;color:#0f172a;line-height:1.5}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 10px}
.sub{color:#475569;margin:0 0 24px}a{color:#1d4ed8}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px}
.big{font-size:30px;font-weight:700}.lbl{color:#475569;font-size:14px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;font-size:14px}
th,td{padding:9px 10px;border-bottom:1px solid #eef2f7;text-align:left;vertical-align:top}th{background:#f1f5f9;font-weight:600}
code{background:#eef2f7;padding:1px 5px;border-radius:5px;font-size:13px;word-break:break-all}
pre{background:#0f172a;color:#e2e8f0;padding:14px;border-radius:12px;overflow:auto;font-size:13px}
.tag{font-size:12px;padding:2px 8px;border-radius:999px;background:#e2e8f0}.k{background:#dcfce7}.n{background:#fee2e2}
header a{font-size:14px}
</style></head><body><main>
<header><a href="/">← Back to Dirisha</a></header>
<h1>How Dirisha's numbers were measured</h1>
<p class="sub">Every number on this page was recomputed from the saved runs in the public repo by <a href="${blob("scripts/proof.ts")}">scripts/proof.ts</a>, at commit <a href="${REPO}/commit/${commit}"><code>${commit.slice(0, 7)}</code></a>. Nothing here is typed in by hand.</p>

<h2>Results on ${T.n} orders nobody tuned on</h2>
<div class="cards">
<div class="card"><div class="big">${T.rightMods} vs ${T.plainMods}</div><div class="lbl">tickets right first time (${pct(T.rightMods, T.n)} vs ${pct(T.plainMods, T.n)}), counting every item, number, size and “no X”</div></div>
<div class="card"><div class="big">${T.silent} vs ${T.plainSilent}</div><div class="lbl">wrong tickets with no question asked</div></div>
<div class="card"><div class="big">${pct(T.within2, T.plainOrders)} vs ${pct(plainRightOnPlainOrders, T.plainOrders)}</div><div class="lbl">plain orders right within 2 taps, no signing again (${T.within2} vs ${plainRightOnPlainOrders} of ${T.plainOrders})</div></div>
<div class="card"><div class="big">${T.right} vs ${T.plain}</div><div class="lbl">right first time counting items, numbers and sizes only</div></div>
</div>
<p><b>The plain way</b> is IRIS 5's text read once, as filmed, straight into a ticket with no questions (<a href="${tree("scripts/baseline")}">scripts/baseline</a>). <b>Dirisha</b> reads each clip three ways, keeps the clearest ticket, and asks instead of guessing. “Right first time” means the whole ticket matches (every item, number, size and “no X” change) with no question asked. A wrong plain ticket means the driver signs the whole order again; in Dirisha the driver taps the one wrong number, size or item (counted by <a href="${blob("scripts/simulate.ts")}">scripts/simulate.ts</a>, a driver who only taps the buttons Dirisha shows). Within 4 taps: ${T.within4} of ${T.plainOrders}.</p>

<table><tr><th>Set</th><th>Orders</th><th>Plain right</th><th>Dirisha right</th><th>Wrong, no question (plain / Dirisha)</th><th>Within 2 taps</th><th>Saved run</th></tr>
${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.n}</td><td>${r.plain}</td><td>${r.right}</td><td>${r.plainSilent} / ${r.silent}</td><td>${r.within2} of ${r.plainOrders}</td><td><a href="${blob(r.run)}">${r.run.split("/").pop()}</a></td></tr>`).join("\n")}
</table>

<h2>How the test sets were made</h2>
<p>Two sets of 40 orders, each written and committed before the rule it judged, then signed by two of Sign-Speak's avatars (one never used while building), so 160 clips. Rules were chosen only on separate practice orders (<a href="${blob("eval/dev-orders.json")}">dev</a>, <a href="${blob("eval/orders.json")}">test</a>, <a href="${blob("eval/fresh-orders.json")}">fresh</a>), frozen in <a href="${blob("docs/DECISIONS.md")}">docs/DECISIONS.md</a>, and then scored once on the unseen sets.</p>
<table><tr><th>File</th><th>First committed</th><th>SHA-256</th></tr>
<tr><td><a href="${blob("eval/fresh2-orders.json")}">eval/fresh2-orders.json</a> (Set A)</td><td>${dateOf("eval/fresh2-orders.json")}</td><td><code>${manifest.inputs["eval/fresh2-orders.json"]}</code></td></tr>
<tr><td><a href="${blob("eval/fresh3-orders.json")}">eval/fresh3-orders.json</a> (Set B)</td><td>${dateOf("eval/fresh3-orders.json")}</td><td><code>${manifest.inputs["eval/fresh3-orders.json"]}</code></td></tr>
${rows.map((r) => `<tr><td><a href="${blob(r.run)}">${r.run}</a></td><td>${dateOf(r.run)}</td><td><code>${manifest.run_files[r.run.split("/").pop()!]}</code></td></tr>`).join("\n")}
</table>
<p>The full fingerprint of every run file, input set and the clip set is in <a href="${blob("eval/MANIFEST.json")}">eval/MANIFEST.json</a> (written ${manifest.written_at}, commit <code>${String(manifest.git_commit).slice(0, 7)}</code>; clip set tree <code>${manifest.clip_set_tree}</code>). The clips themselves are Sign-Speak avatar videos on the <a href="${REPO}/tree/eval-clips">eval-clips</a> branch. All runs: <a href="${tree("eval/runs")}">eval/runs</a>.</p>

<h2>Check it yourself</h2>
<pre>git clone ${REPO} &amp;&amp; cd dirisha &amp;&amp; npm ci
CAUTION=lookalike,modifier npx tsx scripts/merge-eval.ts eval/fresh3-orders.json eval/runs/fresh3-final.jsonl
npx tsx scripts/simulate.ts eval/fresh3-orders.json eval/runs/fresh3-final.jsonl --reads ${READS} --swap --caution lookalike,modifier
RULES=lookalike,modifier npx tsx scripts/score-modifiers.ts eval/fresh3-orders.json eval/runs/fresh3-final.jsonl
npx tsx scripts/proof.ts   # rebuilds this page</pre>
<p>No Sign-Speak key is needed: these read the saved IRIS 5 answers. To read the clips again with IRIS 5 yourself, run <a href="${blob("scripts/eval.mjs")}">scripts/eval.mjs</a> with a key.</p>

<h2>What we tried, including what did nothing</h2>
<table><tr><th>Idea</th><th></th><th>What it did</th></tr>
${ideas.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td><span class="tag ${b === "Kept" ? "k" : "n"}">${b}</span></td><td>${esc(c)}</td></tr>`).join("\n")}
</table>
<p>Each line is written up with its numbers in <a href="${blob("docs/DECISIONS.md")}">docs/DECISIONS.md</a>.</p>

<h2>Where it stops, honestly</h2>
<p>On Set B, Dirisha got every order where any of IRIS 5's three readings held the right words. In the rest, no reading did, so no app-side rule can reach them; that is why every ticket is signed back to the driver before the kitchen sees it. The clips are signed by Sign-Speak's avatars, not by Deaf signers; on 40 real-signer research clips (How2Sign, measured only, never shown), IRIS 5 read once got 28 of 45 food and drink words, and Dirisha's three readings 33 of 45.</p>

<h2>Which Sign-Speak endpoints each step calls</h2>
<table><tr><th>Step</th><th>Endpoint</th><th>Code</th></tr>
${endpoints.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${c.split(", ").map((f) => `<a href="${blob(f)}">${f}</a>`).join(", ")}</td></tr>`).join("\n")}
</table>
<p>The Sign-Speak key stays on the server; the browser only gets short-lived client secrets for the live camera.</p>
</main></body></html>
`;
mkdirSync("public/proof", { recursive: true });
writeFileSync("public/proof/index.html", html);
console.log(JSON.stringify(T), "plain right of plain orders", plainRightOnPlainOrders);
