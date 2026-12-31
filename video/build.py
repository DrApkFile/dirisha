# Builds the demo video in Kene's house style: scenes from the recorded frames, each held or sped up
# to its voiceover paragraph, subtitles burned in line by line, original music underneath, end card.
import json, os, re, subprocess, sys
V = "video/out"
VO = "video/VOICEOVER.md"
data = json.load(open(f"{V}/marks.json"))
t0, marks, frames = data["t0"], data["marks"], data["frames"]
paras = [p.strip() for p in open(VO).read().split("\n\n") if p.strip()]
names = ["hook", "problem", "sample1", "ticket", "swap", "confirm", "sample2", "tap", "sample3", "spell", "reply", "numbers"]
assert len(paras) == len(names), (len(paras), len(names))
WPS = 2.45
# With an AI voiceover (video/voice.mjs), each scene lasts as long as its spoken paragraph plus a beat.
VOJ = f"{V}/vo.json"
vo = json.load(open(VOJ)) if os.path.exists(VOJ) else None
if vo: assert len(vo["lengths"]) == len(names), (len(vo["lengths"]), len(names))
def run(*a): subprocess.run(a, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
times = {m["name"]: m["t"] for m in marks}
order = names + ["end"]
clips, durations = [], []
for i, name in enumerate(names):
    start, stop = times[name], times[order[i + 1]]
    target = round(vo["lengths"][i] + 0.6, 2) if vo else round(len(paras[i].split()) / WPS + 0.8, 2)
    fs = [f for f in frames if start <= f["t"] - t0 < stop]
    before = [f for f in frames if f["t"] - t0 < start]
    if before: fs = [dict(before[-1], t=t0 + start)] + fs
    if not fs: fs = [dict(frames[-1], t=t0 + start)]
    lst = f"{V}/scene_{i}.txt"
    with open(lst, "w") as fh:
        for j, f in enumerate(fs):
            nxt = fs[j + 1]["t"] if j + 1 < len(fs) else t0 + stop
            fh.write(f"file '{f['name']}'\nduration {max(0.034, nxt - f['t']):.3f}\n")
        fh.write(f"file '{fs[-1]['name']}'\n")
    raw = max(0.1, stop - start)
    speed = raw / target if raw > target else 1.0
    clip = f"{V}/scene_{i}.mp4"
    if name == "numbers":
        run("ffmpeg", "-y", "-loop", "1", "-i", f"{V}/numbers.png", "-t", f"{target}", "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", clip)
    else:
        vf = f"fps=30,setpts=PTS/{speed:.4f},tpad=stop_mode=clone:stop_duration={max(0, target - raw / speed) + 0.2:.2f},trim=duration={target},format=yuv420p"
        run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-vf", vf, "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20", clip)
    clips.append(os.path.basename(clip)); durations.append(target)
run("ffmpeg", "-y", "-loop", "1", "-i", f"{V}/endcard.png", "-t", "4", "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", f"{V}/scene_end.mp4")
clips.append("scene_end.mp4"); durations.append(4.0)
with open(f"{V}/all.txt", "w") as fh:
    for c in clips: fh.write(f"file '{c}'\n")
run("ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", f"{V}/all.txt", "-c", "copy", f"{V}/silent.mp4")
total = sum(durations)

def ts(s): return f"{int(s//3600)}:{int(s%3600//60):02d}:{s%60:05.2f}"
ass = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1280", "PlayResY: 720", "",
       "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV",
       "Style: Sub,DejaVu Sans,30,&H00FFFFFF,&H00000000,&HB0161B1E,0,3,10,0,2,80,80,40", "",
       "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
cursor = 0.0
for i, p in enumerate(paras):
    chunks, cur = [], []
    for w in p.split():
        cur.append(w)
        if len(cur) >= 9 or (re.search(r"[.?!,]$", w) and len(cur) >= 5):
            chunks.append(" ".join(cur)); cur = []
    if cur: chunks.append(" ".join(cur))
    spoken = (vo["lengths"][i] if vo else durations[i] - 0.4)
    per = spoken / sum(len(c.split()) for c in chunks)
    t = cursor + 0.2
    for c in chunks:
        d = len(c.split()) * per
        ass.append(f"Dialogue: 0,{ts(t)},{ts(t + d)},Sub,,0,0,0,,{c}")
        t += d
    cursor += durations[i]
open(f"{V}/subs.ass", "w").write("\n".join(ass) + "\n")

# Original music made here (a slow four-chord pad), so nothing is copyrighted.
chords = [(261.63, 329.63, 392.00), (220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (196.00, 246.94, 293.66)]
bar = 4.0
expr = []
for k, (a, b, c) in enumerate(chords):
    cond = f"between(mod(t,{bar*4}),{k*bar},{(k+1)*bar})"
    expr.append(f"{cond}*(sin(2*PI*{a}*t)+sin(2*PI*{b}*t)+0.8*sin(2*PI*{c}*t)+0.5*sin(2*PI*{a/2}*t))")
aexpr = f"0.05*(0.6+0.4*sin(2*PI*t/{bar}))*({'+'.join(expr)})"
run("ffmpeg", "-y", "-f", "lavfi", "-i", f"aevalsrc={aexpr.replace(',', chr(92) + ',')}:s=44100:d={total:.2f}", "-af", f"lowpass=f=1800,aecho=0.8:0.7:60:0.3,afade=t=in:d=2,afade=t=out:st={total-3:.2f}:d=3", "-c:a", "aac", "-b:a", "160k", f"{V}/music.m4a")
if vo:
    # Each paragraph starts 0.2 s into its scene; the music dips under the voice (sidechain ducking).
    ins, parts, start = [], [], 0.0
    for i in range(len(names)):
        ins += ["-i", f"{V}/vo_{i}.wav"]
        ms = int((start + 0.2) * 1000)
        parts.append(f"[{i}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={ms}|{ms}[v{i}]")
        start += durations[i]
    n = len(names)
    graph = ";".join(parts) + ";" + "".join(f"[v{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,apad=whole_dur={total:.2f},asplit=2[voice][key];" + \
        f"[{n}:a]volume=1.6[mus];[mus][key]sidechaincompress=threshold=0.015:ratio=10:attack=15:release=450[duck];[voice][duck]amix=inputs=2:normalize=0,alimiter=limit=0.95[mix]"
    run("ffmpeg", "-y", *ins, "-i", f"{V}/music.m4a", "-filter_complex", graph, "-map", "[mix]", "-c:a", "aac", "-b:a", "192k", "-t", f"{total:.2f}", f"{V}/mix.m4a")
    run("ffmpeg", "-y", "-i", f"{V}/silent.mp4", "-i", f"{V}/mix.m4a", "-vf", f"ass={V}/subs.ass", "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-c:a", "copy", "-shortest", "video/dirisha-demo.mp4")
else:
    run("ffmpeg", "-y", "-i", f"{V}/silent.mp4", "-i", f"{V}/music.m4a", "-vf", f"ass={V}/subs.ass", "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-c:a", "copy", "-shortest", "video/dirisha-demo.mp4")
print(f"video/dirisha-demo.mp4 {total:.1f}s", [round(d, 1) for d in durations])
