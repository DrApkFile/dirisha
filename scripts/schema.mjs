// Print the request/response schemas Dirisha depends on, straight from the live contract.
const api = await (await fetch("https://api.sign-speak.com/v1/openapi.json")).json();
const s = api.components.schemas;
const seen = new Set();
function dump(name, depth = 0) {
  if (seen.has(name) || depth > 3 || !s[name]) return;
  seen.add(name);
  console.log(`=== ${name}\n${JSON.stringify(s[name])}`);
  JSON.stringify(s[name]).replace(/#\/components\/schemas\/([A-Za-z0-9_]+)/g, (_, n) => { dump(n, depth + 1); return ""; });
}
for (const n of ["SignTranslationRequest", "SignTranslation", "SignGenerationRequest", "FeedbackRequest"]) dump(n);
const asy = await (await fetch("https://api.sign-speak.com/v1/asyncapi.json")).json();
const txt = JSON.stringify(asy);
for (const k of ["hint", "vocabulary", "prompt", "context", "glossary", "phrases", "n_best", "alternatives"]) {
  const i = txt.indexOf(`"${k}"`);
  console.log(`asyncapi ${k}:`, i < 0 ? "absent" : txt.slice(Math.max(0, i - 200), i + 400));
}
// Claims to check (Jan 1): option names some guides give for IRIS 5. Print every place each word appears.
const oa = JSON.stringify(api);
for (const k of ["single_recognition", "single", "continuous", "glimpse", "iris.5.view", "iris.5.gaze", "log", "exp(", "confidence", "region"]) {
  for (const [name, t] of [["openapi", oa], ["asyncapi", txt]]) {
    let i = -1, n = 0; const hits = [];
    while ((i = t.indexOf(k, i + 1)) >= 0 && n < 6) { hits.push(t.slice(Math.max(0, i - 160), i + 220).replace(/\s+/g, " ")); n++; }
    console.log(`CLAIM ${name} ${k}: ${hits.length ? "\n  - " + hits.join("\n  - ") : "absent"}`);
  }
}
const models = await (await fetch("https://api.sign-speak.com/v1/models", { headers: { Authorization: `Bearer ${process.env.SIGNSPEAK_API_KEY}` } })).json().catch(() => null);
console.log("MODELS", JSON.stringify(models)?.slice(0, 3000));
