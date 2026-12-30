"""Human-signed check on How2Sign (CC BY-NC 4.0, research use, Duarte et al., CVPR 2021).

Picks short test-split clips whose English mentions food or ordering words (word list fixed below,
chosen before any result was seen), sends each to IRIS 5, and stores the raw answers.
Clips are used only to measure; they are never committed or shown. Never prints the key.
"""
import base64, csv, io, json, os, re, subprocess, sys, time, urllib.request, uuid, zipfile

API = "https://api.sign-speak.com/v1"
KEY = os.environ["SIGN_SPEAK_API_KEY"].strip()
MODELS = [m.strip() for m in os.environ.get("MODELS", "iris.5.glance").split(",") if m.strip()]
LIMIT = int(os.environ.get("LIMIT", "40"))
FOOD = {"burger","burgers","hamburger","cheeseburger","chicken","sandwich","sandwiches","nugget","nuggets","wrap","fries","fry","salad",
        "coke","soda","water","coffee","milkshake","shake","ice","cream","cone","order","eat","food","drink","menu","pizza","bread",
        "cheese","milk","sugar","egg","eggs","meat","onion","onions","tomato","tomatoes","lettuce","pickle","pickles","sauce","cup","large","small","medium"}
CLIPS_ID = "1qTIXFsu8M55HrCiaGv7vZ7GkdB3ubjaG"   # test split, frontal RGB clips (2.2 GB)
TEXT_ID = "1AgwBZW26kFHS4CWNMQTCMPGkBPkH3qCu"    # test split, re-aligned English

def sh(*a): subprocess.run(a, check=True)
sh(sys.executable, "-m", "pip", "install", "-q", "gdown")
import gdown  # noqa: E402
os.makedirs("h2s", exist_ok=True)
if not os.path.exists("h2s/text.csv"): gdown.download(id=TEXT_ID, output="h2s/text.csv", quiet=True)
raw = open("h2s/text.csv", encoding="utf-8").read()
rows = list(csv.DictReader(io.StringIO(raw), delimiter="\t"))
print("columns", list(rows[0].keys()))
def words(s): return re.findall(r"[a-z']+", s.lower())
picked = []
for r in rows:
    sent = r.get("SENTENCE") or r.get("sentence") or ""
    start, end = float(r.get("START_REALIGNED") or r.get("START") or 0), float(r.get("END_REALIGNED") or r.get("END") or 0)
    w = words(sent)
    hits = sorted(set(w) & FOOD)
    if len(hits) >= 2 and 2.0 <= end - start <= 10.0 and 3 <= len(w) <= 16:
        picked.append({"name": r.get("SENTENCE_NAME"), "said": sent, "food_words": hits, "seconds": round(end - start, 2)})
picked = picked[:LIMIT]
print("picked", len(picked), "of", len(rows))
if not os.path.exists("h2s/clips.zip"): gdown.download(id=CLIPS_ID, output="h2s/clips.zip", quiet=True)
z = zipfile.ZipFile("h2s/clips.zip")
names = {os.path.basename(n).rsplit(".", 1)[0]: n for n in z.namelist() if n.endswith(".mp4")}

def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method, headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Idempotency-Key": str(uuid.uuid4())}, data=json.dumps(body).encode() if body else None)
    try:
        with urllib.request.urlopen(req, timeout=120) as res: return json.load(res)
    except urllib.error.HTTPError as e: return {"status": "error", "http": e.code, "error": json.loads(e.read() or b"{}")}

out = []
for p in picked:
    member = names.get(p["name"])
    if not member: p["error"] = "clip not in zip"; out.append(p); continue
    data = base64.b64encode(z.read(member)).decode()
    for m in MODELS:
        t0 = time.time(); tx = call("POST", "/sign/translations", {"model": m, "input": {"data": data, "mime_type": "video/mp4"}})
        while tx.get("status") in ("queued", "in_progress"): time.sleep(1); tx = call("GET", f"/sign/translations/{tx['id']}")
        p[m] = {"status": tx.get("status"), "text": tx.get("text"), "confidence": tx.get("confidence"), "wall_ms": int((time.time() - t0) * 1000), "seconds": (tx.get("usage") or {}).get("input_seconds"), "error": tx.get("error")}
    out.append(p)
    print(json.dumps({"name": p["name"], "said": p["said"], **{m: (p.get(m) or {}).get("text") for m in MODELS}}))
os.makedirs("eval/runs", exist_ok=True)
with open(f"eval/runs/human-{os.environ.get('LABEL', 'run')}.jsonl", "w") as f:
    for p in out: f.write(json.dumps(p) + "\n")
