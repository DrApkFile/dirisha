// Prints billed usage and quota for this key, so big eval runs stay inside the credit. Never prints the key.
const KEY = process.env.SIGN_SPEAK_API_KEY.trim();
const start = Math.floor(Date.parse("2026-12-01T00:00:00Z") / 1000);
for (const path of [`/usage?start_time=${start}`, `/usage?start_time=${start}&group_by=modality`]) {
  const r = await fetch(`https://api.sign-speak.com/v1${path}`, { headers: { Authorization: `Bearer ${KEY}` } });
  const t = await r.text();
  console.log(`=== ${path} ${r.status}`);
  console.log(t.slice(0, 4000));
}
