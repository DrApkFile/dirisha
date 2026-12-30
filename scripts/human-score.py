"""Scores the How2Sign human-signer run: how many of the food or drink words the signer said IRIS 5 got back,
and how many of all the words. Usage: python3 scripts/human-score.py eval/runs/human-base2.jsonl"""
import json, re, sys
norm = lambda s: re.findall(r"[a-z']+", (s or "").lower())
stem = lambda w: w[:-1] if w.endswith("s") and len(w) > 3 else w
rows = [json.loads(l) for l in open(sys.argv[1])]
models = sorted({k for r in rows for k in r if k.startswith("iris")})
for m in models:
    food_hit = food_all = word_hit = word_all = done = exact = 0
    for r in rows:
        got = r.get(m) or {}
        if got.get("status") != "completed":
            continue
        done += 1
        heard = {stem(w) for w in norm(got.get("text"))}
        said = norm(r["said"])
        for w in r["food_words"]:
            food_all += 1
            food_hit += stem(w) in heard
        word_all += len(said)
        word_hit += sum(stem(w) in heard for w in said)
        exact += norm(got.get("text")) == said
    print(f"{m}: {done}/{len(rows)} clips read; food words recovered {food_hit}/{food_all} ({100*food_hit/max(1,food_all):.0f}%); all words {100*word_hit/max(1,word_all):.0f}%; whole sentence exact {exact}")
