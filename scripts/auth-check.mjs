// Which auth scheme does this key work with? Never prints the key.
const raw = process.env.SIGN_SPEAK_API_KEY || "";
const key = raw.trim();
console.log(JSON.stringify({ keyLength: raw.length, hadSurroundingSpace: raw !== key, looksLikeBearerPrefix: /^bearer\s/i.test(key) }));
const k = key.replace(/^bearer\s+/i, "");
const tries = [
  ["GET v1 translation (Bearer)", "https://api.sign-speak.com/v1/sign/translations/slrtx_doesnotexist", { Authorization: `Bearer ${k}` }],
  ["GET v1 translation (X-api-key)", "https://api.sign-speak.com/v1/sign/translations/slrtx_doesnotexist", { "X-api-key": k }],
  ["POST produce-sign (Bearer)", "https://api.sign-speak.com/produce-sign", { Authorization: `Bearer ${k}` }, { english: "Hello", request_class: "BLOCKING", resolution: 512, model: "MALE" }],
  ["POST produce-sign (X-api-key)", "https://api.sign-speak.com/produce-sign", { "X-api-key": k }, { english: "Hello", request_class: "BLOCKING", resolution: 512, model: "MALE" }],
];
for (const [name, url, h, body] of tries) {
  const res = await fetch(url, { method: body ? "POST" : "GET", headers: { ...h, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = res.headers.get("content-type")?.includes("json") ? (await res.text()).slice(0, 200) : `[${res.headers.get("content-type")}]`;
  console.log(JSON.stringify({ name, status: res.status, text }));
}
