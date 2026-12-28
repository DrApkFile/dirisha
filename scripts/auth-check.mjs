// Checks the key against the v1 API using free read endpoints. Never prints the key.
const key = (process.env.SIGN_SPEAK_API_KEY || "").trim();
console.log(JSON.stringify({ keyPrefix: key.slice(0, 7), keyLength: key.length }));
const API = "https://api.sign-speak.com/v1";
for (const path of ["/models", "/avatars", "/usage", "/languages"]) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${key}` } });
  const body = await res.text();
  console.log(JSON.stringify({ path, status: res.status, body: body.slice(0, 1500) }));
}
