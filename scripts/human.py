"""Human-signed check on How2Sign (CC BY-NC 4.0, research use, Duarte et al., CVPR 2021).

Picks short clips (from the Hugging Face mirror of How2Sign sentence clips) whose English names a food or drink (word list fixed below,
chosen before any result was seen), sends each to IRIS 5, and stores the raw answers.
Clips are used only to measure; they are never committed or shown. Never prints the key.
"""
import base64, csv, io, json, os, re, subprocess, sys, time, urllib.request, uuid, zipfile

API = "https://api.sign-speak.com/v1"
KEY = os.environ["SIGN_SPEAK_API_KEY"].strip()
MODELS = [m.strip() for m in os.environ.get("MODELS", "iris.5.glance").split(",") if m.strip()]
LIMIT = int(os.environ.get("LIMIT", "40"))
# Same capture variants as scripts/eval.mjs: as filmed, half a second of still lead-in, slowed with a lead-in.
VARIANTS = [v.strip() for v in os.environ.get("VARIANTS", "raw").split(",") if v.strip()]
FILTERS = {"pad": "tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone",
           "padslow": "setpts=PTS/0.75,tpad=start_duration=0.5:start_mode=clone:stop_duration=0.5:stop_mode=clone"}
def prepare(path, variant):
    if variant == "raw": return path
    out = f"/tmp/h2s-{os.path.basename(path)}-{variant}.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-vf", f"{FILTERS[variant]},scale=trunc(iw/2)*2:trunc(ih/2)*2",
                    "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", out], check=True)
    return out
REPO = "martinctl/how2sign-asl-clips"   # How2Sign sentence clips (CC BY-NC 4.0), one train shard
FOOD_NOUNS = {"burger","burgers","hamburger","hamburgers","cheeseburger","chicken","sandwich","sandwiches","nugget","nuggets","wrap","wraps",
              "fries","salad","salads","coke","soda","water","coffee","milkshake","shake","shakes","cream","cone","pizza","bread","cheese",
              "milk","sugar","egg","eggs","meat","onion","onions","tomato","tomatoes","lettuce","pickle","pickles","sauce","food","drink","eat","cup"}
from huggingface_hub import HfApi, hf_hub_download  # noqa: E402
import pandas as pd  # noqa: E402
files = HfApi().list_repo_files(REPO, repo_type="dataset")
meta_path = hf_hub_download(REPO, next(f for f in files if f.endswith("metadata.parquet")), repo_type="dataset")
meta = pd.read_parquet(meta_path)
print("columns", list(meta.columns), "rows", len(meta))
by_stem = {os.path.basename(f).rsplit(".", 1)[0]: f for f in files if f.endswith(".mp4")}
def words(s): return re.findall(r"[a-z']+", str(s).lower())
picked = []
for _, r in meta.iterrows():
    w = words(r["sentence"])
    hits = sorted(set(w) & FOOD_NOUNS)
    dur = float(r["duration"])
    if hits and 2.0 <= dur <= 10.0 and 3 <= len(w) <= 16:
        stem = next((k for k in (str(r.get("sentence_name", "")), str(r["sentence_id"])) if k in by_stem), None)
        if stem: picked.append({"name": stem, "said": r["sentence"], "food_words": hits, "seconds": round(dur, 2)})
picked = picked[:LIMIT]
print("picked", len(picked))

def call(method, path, body=None):
    idem = str(uuid.uuid4())
    for attempt in range(8):
        req = urllib.request.Request(API + path, method=method, headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Idempotency-Key": idem}, data=json.dumps(body).encode() if body else None)
        try:
            with urllib.request.urlopen(req, timeout=120) as res: return json.load(res)
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and attempt < 7:
                time.sleep(float(e.headers.get("Retry-After") or 0) or 3 * (attempt + 1)); continue
            try: err = json.loads(e.read() or b"{}")
            except Exception: err = {}
            return {"status": "error", "http": e.code, "error": err}
        except Exception as e:  # network hiccup
            if attempt < 7: time.sleep(3 * (attempt + 1)); continue
            return {"status": "error", "error": str(e)[:200]}

out = []
for p in picked:
    local = hf_hub_download(REPO, by_stem[p["name"]], repo_type="dataset")
    for v in VARIANTS:
      data = base64.b64encode(open(prepare(local, v), "rb").read()).decode()
      for model in MODELS:
        m = model if v == "raw" else f"{model}@{v}"
        t0 = time.time(); tx = call("POST", "/sign/translations", {"model": model, "input": {"data": data, "mime_type": "video/mp4"}})
        while tx.get("status") in ("queued", "in_progress"): time.sleep(2); tx = call("GET", f"/sign/translations/{tx['id']}")
        p[m] = {"status": tx.get("status"), "text": tx.get("text"), "confidence": tx.get("confidence"), "wall_ms": int((time.time() - t0) * 1000), "seconds": (tx.get("usage") or {}).get("input_seconds"), "error": tx.get("error")}
    out.append(p)
    print(json.dumps({"name": p["name"], "said": p["said"], **{k: v.get("text") for k, v in p.items() if k.startswith("iris")}}))
os.makedirs("eval/runs", exist_ok=True)
with open(f"eval/runs/human-{os.environ.get('LABEL', 'run')}.jsonl", "w") as f:
    for p in out: f.write(json.dumps(p) + "\n")
