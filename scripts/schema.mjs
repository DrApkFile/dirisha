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
