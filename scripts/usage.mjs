// Prints billed usage and quota for this key, so big eval runs stay inside the credit. Never prints the key.
const KEY = process.env.SIGN_SPEAK_API_KEY.trim();
for (const path of ["/usage", "/models"]) {
  const r = await fetch(`https://api.sign-speak.com/v1${path}`, { headers: { Authorization: `Bearer ${KEY}` } });
  const t = await r.text();
  console.log(`=== ${path} ${r.status}`);
  console.log(t.slice(0, 4000));
}
