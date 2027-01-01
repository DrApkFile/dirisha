"""Original background music for the demo video, made here so nothing is copyrighted.
A warm 84 BPM loop in C (C, Am, F, G): a soft pad, a plucked arpeggio, a light kick and shaker.
Usage: python3 video/music.py SECONDS OUT.wav"""
import sys, wave
import numpy as np

SR = 44100
secs = float(sys.argv[1]); out = sys.argv[2]
n = int(SR * secs)
t = np.arange(n) / SR
bpm = 84.0; beat = 60.0 / bpm; bar = 4 * beat
note = lambda m: 440.0 * 2 ** ((m - 69) / 12)
# Chords as MIDI notes: C, Am, F, G
chords = [[48, 60, 64, 67], [45, 57, 60, 64], [41, 53, 57, 60], [43, 55, 59, 62]]
ci = ((t // bar) % 4).astype(int)

pad = np.zeros(n)
for k, ch in enumerate(chords):
    mask = ci == k
    tt = t[mask]
    s = np.zeros(mask.sum())
    for j, m in enumerate(ch):
        f = note(m)
        for det in (-0.12, 0.12):  # two slightly detuned voices for warmth
            ff = f * 2 ** (det / 12)
            s += np.sin(2 * np.pi * ff * tt) + 0.25 * np.sin(4 * np.pi * ff * tt) + 0.08 * np.sin(6 * np.pi * ff * tt)
    pad[mask] = s / (len(ch) * 2)
# Soften chord changes
pos = (t % bar) / bar
pad *= np.clip(np.minimum(pos / 0.04, (1 - pos) / 0.04), 0, 1) * 0.6 + 0.4

# Plucked arpeggio, eighth notes over the chord, one octave up
arp = np.zeros(n)
eighth = beat / 2
idx = (t // eighth).astype(int)
tin = t - idx * eighth
pattern = [1, 2, 3, 2, 1, 2, 3, 0]
for k, ch in enumerate(chords):
    for p in range(8):
        mask = (ci == k) & (idx % 8 == p)
        f = note(ch[pattern[p]] + 12)
        arp[mask] = (np.sin(2 * np.pi * f * tin[mask]) + 0.3 * np.sin(4 * np.pi * f * tin[mask])) * np.exp(-tin[mask] * 7)

# Light kick on beats 1 and 3, shaker on the off-beats
bidx = (t // beat).astype(int); tb = t - bidx * beat
kick = np.where(bidx % 2 == 0, np.sin(2 * np.pi * (55 + 90 * np.exp(-tb * 25)) * tb) * np.exp(-tb * 9), 0.0)
rng = np.random.default_rng(7)
noise = rng.standard_normal(n)
hat_t = (t + eighth) % beat  # off-beat eighths
hat = noise * np.exp(-hat_t * 60) * 0.5
hat = np.convolve(hat, [1, -0.9], mode="same")  # crude high-pass

mix = 0.55 * pad + 0.35 * arp + 0.45 * kick + 0.06 * hat
# Fade in and out
fade = np.minimum(1, np.minimum(t / 2.0, (secs - t) / 3.0)).clip(0, 1)
mix *= fade
# Gentle stereo: arpeggio a little right, pad a little left
left = mix + 0.08 * pad - 0.05 * arp
right = mix - 0.08 * pad + 0.05 * arp
st = np.stack([left, right], axis=1)
rms = np.sqrt(np.mean(st ** 2))
st *= (10 ** (-18 / 20)) / rms  # about -18 dBFS RMS
st = np.clip(st, -0.98, 0.98)
with wave.open(out, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype(np.int16).tobytes())
print(f"music {secs:.1f}s -> {out}")
