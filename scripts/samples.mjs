// Makes the no-camera sample clips with Sign-Speak's avatar and prints them base64 in the log,
// so they can be added to the repo by the maintainer. Never prints the key.
const API = "https://api.sign-speak.com/v1";
const key = (process.env.SIGN_SPEAK_API_KEY || "").trim();
const auth = { Authorization: `Bearer ${key}` };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const samples = [
  ["s1", "I want two cheeseburgers and a large fries."],
  ["s2", "One burger with no onions and a coke, please."],
  ["s3", "Can I get a chicken sandwich and a pizza?"],
];
for (const [id, text] of samples) {
  const res = await fetch(`${API}/sign/generations`, { method: "POST", headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ model: "slg.3.md", input: { text }, avatar: "v2-subject-3", background: "solid", background_color: "#1E293B" }) });
  let g = await res.json();
  for (let i = 0; i < 120 && !["completed", "failed", "canceled"].includes(g.status); i++) {
    await sleep(2000);
    g = await (await fetch(`${API}/sign/generations/${g.id}`, { headers: auth })).json();
  }
  if (g.status !== "completed") { console.log(`SAMPLE ${id} FAILED ${JSON.stringify(g.error)}`); continue; }
  const bytes = Buffer.from(await (await fetch(g.output.url)).arrayBuffer());
  const b64 = bytes.toString("base64");
  console.log(`SAMPLE ${id} BEGIN ${bytes.length} ${g.output.duration_sec}`);
  for (let i = 0; i < b64.length; i += 8000) console.log(`B64 ${id} ${b64.slice(i, i + 8000)}`);
  console.log(`SAMPLE ${id} END`);
}
