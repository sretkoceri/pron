#!/usr/bin/env python3
"""Synthesises an episode's soundtrack from the timing data render.mjs exports. No samples, only maths.
   usage: python audio.py out/ocean-depth.audio.json out/ocean-depth.wav      (needs numpy, scipy)"""
import json, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 48000
d = json.load(open(sys.argv[1])); N = int(d['duration'] * SR); T = np.arange(N) / SR; rng = np.random.default_rng(7)
mix = np.zeros((N, 2)); wet = np.zeros((N, 2))
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'bandpass', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'lowpass', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'highpass', fs=SR, output='sos'), x)
def noise(n): return rng.standard_normal(n)
def ramp(pts): return np.interp(T, [p[0] for p in pts], [p[1] for p in pts])
def add(sig, t, g=1.0, pan=0.0, rev=0.0):
    i = int(t * SR); a = max(0, -i); i = max(0, i); n = min(len(sig) - a, N - i)
    if n <= 0: return
    s = np.stack([sig[a:a + n] * np.cos((pan + 1) * np.pi / 4), sig[a:a + n] * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414
    mix[i:i + n] += s; wet[i:i + n] += s * rev
W = d['water']; camY = np.interp(T, np.arange(len(d['camY'])) / 20, d['camY']); under = np.clip((d['waterY'] + .2 - camY) / .6, 0, 1)
depth = np.clip((d['waterY'] - camY) / 57, 0, 1); speed = np.interp(T, np.arange(len(d['speed'])) / 20, d['speed'])

# --- chalk: gritty noise shaped by each stroke, a tap where the stick lands, a little squeak
base = noise(N); grit = np.abs(lp(noise(N), 900)); grit /= grit.max()
dry_ch = bp(base, 1700, 7200) * (.35 + 1.5 * grit) + .5 * bp(noise(N), 500, 1300) * grit; wet_ch = bp(base, 500, 2400) * (.4 + 1.3 * grit)
env = np.zeros(N); envw = np.zeros(N); last = -9
for s in d['strokes']:
    a, b = int(s['t0'] * SR), int(s['t1'] * SR)
    if b - a < 8 or b > N: continue
    n = b - a; v = min(1.3, s['L'] / max(1e-3, s['t1'] - s['t0']) / 4.2 / (3.6 if s['big'] else 1)); e = np.minimum(1, np.minimum(np.arange(n) / (.004 * SR), np.arange(n)[::-1] / (.010 * SR)))
    if s['tape']: e = np.ones(n); v = min(.75, v * .45)
    u = under[a]; tgt = envw if u > .5 else env; tgt[a:b] = np.maximum(tgt[a:b], e * (.35 + .65 * v) * (.6 if s['tape'] else 1))
    if not s['tape'] and s['t0'] - last > .035:
        m = int(.045 * SR); q = np.arange(m) / SR; tap = np.sin(2 * np.pi * (260 if u > .5 else 820 + rng.uniform(-120, 160)) * q) * np.exp(-q * 160) + .7 * bp(noise(m), 900, 5000) * np.exp(-q * 230)
        add(tap, s['t0'], .16 * (.5 if u > .5 else 1), -.25 + .3 * s['x'] if not s['big'] else 0, .25); last = s['t0']
        if u < .5 and rng.random() < .10: q = np.arange(int(.05 * SR)) / SR; add(np.sin(2 * np.pi * (2700 * q + 4500 * q * q)) * np.sin(np.pi * q / .05) ** 2, s['t0'] + .02, .018, 0, .3)
c = dry_ch * env * .30 + wet_ch * envw * .15; mix += c[:, None] * [1.04, .96]; wet += c[:, None] * .20

# --- classroom air: room tone, birds beyond the window, a clock that stops at the water
room = lp(noise(N), 420) * .020 + bp(noise(N), 2500, 9000) * .0011; mix += (room * (1 - under))[:, None]
for t0 in (.7, 1.9, 3.1, 49.9, 51.0, 52.6):
    for k in range(rng.integers(2, 5)):
        q = np.arange(int(.085 * SR)) / SR; f0 = rng.uniform(3300, 4600); add(np.sin(2 * np.pi * (f0 * q + rng.uniform(-9000, 9000) * q * q)) * np.sin(np.pi * q / .085) ** 2, t0 + k * .13 + rng.uniform(0, .03), .016, .7, .9)
for t0 in np.arange(.5, d['duration'], 1.0):
    if under[int(t0 * SR)] < .1: q = np.arange(int(.03 * SR)) / SR; add(np.sin(2 * np.pi * 2100 * q) * np.exp(-q * 300), t0, .022, -.5, .5)

# --- the plunge
q = np.arange(int(1.6 * SR)) / SR; nz = noise(len(q)); spl = bp(nz, 300, 5200) * np.exp(-q * 5) * np.minimum(1, q / .01) + 1.6 * np.sin(2 * np.pi * (44 * q + 9 * (1 - np.exp(-q * 9)))) * np.exp(-q * 3.2); add(spl, W + .22, .42, 0, .5)
for i in range(90):
    f = rng.uniform(260, 1500); m = int(rng.uniform(.03, .10) * SR); q = np.arange(m) / SR; add(np.sin(2 * np.pi * (f * q + f * 3.2 * q * q)) * np.sin(np.pi * np.arange(m) / m) ** 1.5, W + .3 + rng.exponential(.55), rng.uniform(.010, .05), rng.uniform(-.8, .8), .4)
for t0 in (6.5, 7.45, 8.4, 9.35): # diver's breath
    for i in range(16): f = rng.uniform(300, 800); m = int(.05 * SR); q = np.arange(m) / SR; add(np.sin(2 * np.pi * (f * q + f * 3 * q * q)) * np.sin(np.pi * np.arange(m) / m), t0 + rng.uniform(0, .4), .014, rng.uniform(-.4, .4), .5)

# --- water: rumble that grows with depth, hiss that rises with speed
rum = lp(noise(N), 90, 3); rum /= rum.std(); mix += (rum * under * (.022 + .055 * depth))[:, None]
for ch in (0, 1): w = bp(noise(N), 180, 900); w /= w.std(); mix[:, ch] += w * under * (.004 + .030 * np.clip(speed / 1.2, 0, 1) ** 1.2)

# --- score: slow detuned chords that sink as we do, then lift for the seafloor line
def hz(m): return 440 * 2 ** ((m - 69) / 12)
CH = [(4.6, 11.0, (38, 50, 57, 62, 65, 69)), (10.6, 16.0, (34, 46, 53, 58, 62, 65)), (15.4, 21.8, (31, 43, 50, 55, 58, 65)), (21.2, 27.7, (36, 43, 51, 55, 60, 63)), (27.1, 32.8, (33, 45, 52, 57, 60, 64)), (32.2, 38.6, (29, 41, 48, 53, 57, 60)), (38.5, 43.6, (26, 38, 45, 50, 57)), (42.6, 48.6, (34, 46, 53, 58, 62, 69, 74)), (49.0, 54.2, (38, 50, 57, 62, 66, 69))]
for a, b, notes in CH:
    n = int((b - a + .8) * SR); q = np.arange(n) / SR; e = np.sin(np.pi / 2 * np.clip(q / 1.3, 0, 1)) ** 2 * np.sin(np.pi / 2 * np.clip((b - a + .8 - q) / 1.4, 0, 1)) ** 2
    for k, m in enumerate(notes):
        for det, pan in ((-.0022, -.6), (.0024, .6), (0, 0)):
            f = hz(m) * (1 + det); ph = 2 * np.pi * f * q + .35 * np.sin(2 * np.pi * (.13 + .05 * k) * q + k); s = np.sin(ph) + .32 * np.sin(2 * ph) + .14 * np.sin(3 * ph) + (.07 * np.sin(5 * ph) if m < 60 else 0)
            add(s * e * (.75 + .25 * np.sin(2 * np.pi * .11 * q + k * 1.7)), a, .0125 * (1.5 if m < 40 else 1) * (.55 if b > 54 or a < 5 else 1), pan, .8)
def bell(t, m, g, pan=0.):
    q = np.arange(int(3.2 * SR)) / SR; f = hz(m); add((np.sin(2 * np.pi * f * q + 1.4 * np.exp(-q * 5) * np.sin(2 * np.pi * f * 2.01 * q)) * np.exp(-q * 1.7) + .3 * np.sin(2 * np.pi * f * 2 * q) * np.exp(-q * 3)) * np.minimum(1, q / .004), t, g, pan, .9)
for t, m in ((0.05, 74), (1.12, 77), (1.66, 81), (49.15, 74), (49.86, 78), (50.46, 81)): bell(t, m, .045, .2)
stops = [c['t'] for c in d['cues'] if c['type'] == 'stop']; mel = [(69, 74), (65, 70), (62, 67), (63, 67), (64, 69), (60, 65)]
for t, (a, b) in zip(stops, mel):
    q = np.arange(int(1.9 * SR)) / SR; add(np.sin(2 * np.pi * (38 * q + 16 * (1 - np.exp(-q * 14)) / 1.4)) * np.exp(-q * 2.6) * np.minimum(1, q / .004), t, .40, 0, .12); bell(t + .22, a, .06, -.3); bell(t + .62, b, .05, .3)
# whale, groaning hull, sonar
q = np.arange(int(3.0 * SR)) / SR; f = 170 + 120 * np.sin(np.pi * np.clip(q / 2.6, 0, 1)) ** 2 + 26 * np.sin(2 * np.pi * 1.2 * q); ph = 2 * np.pi * np.cumsum(f) / SR; add((np.sin(ph) + .4 * np.sin(2 * ph) + .15 * np.sin(3 * ph)) * np.sin(np.pi * q / 3.0) ** 1.5, 17.1, .060, -.2, 1.6)
for t0, f0 in ((22.4, 61), (24.0, 47)): q = np.arange(int(1.9 * SR)) / SR; ph = 2 * np.pi * np.cumsum(f0 * (1 + .10 * np.sin(2 * np.pi * .8 * q) + .02 * lp(noise(len(q)), 12) * 40)) / SR; add(np.tanh(2.2 * np.sin(ph) + 1.1 * np.sin(2.76 * ph) + .8 * np.sin(5.4 * ph)) * np.sin(np.pi * q / 1.9) ** 2, t0, .085, .4, .9)
for t0 in (28.7, 30.2, 34.6, 40.3, 41.7): q = np.arange(int(1.2 * SR)) / SR; add(np.sin(2 * np.pi * 1180 * q) * np.exp(-q * 5) * np.minimum(1, q / .003), t0, .030, .1, 1.8)
q = np.arange(int(1.1 * SR)) / SR; so = [c['t'] for c in d['cues'] if c['type'] == 'sunout'][0]; add(np.sin(2 * np.pi * np.cumsum(520 * np.exp(-q * 2.2)) / SR) * np.exp(-q * 2.5) * np.minimum(1, q / .02), so, .055, 0, .8); add(bp(noise(len(q)), 700, 4000) * np.exp(-q * 6) * np.minimum(1, q / .03), so, .05, 0, .4)
bt = [c['t'] for c in d['cues'] if c['type'] == 'bottom'][0]; q = np.arange(int(3.2 * SR)) / SR; add((np.sin(2 * np.pi * (30 * q + 24 * (1 - np.exp(-q * 10)) / 1.2)) * np.exp(-q * 1.3) + .35 * lp(noise(len(q)), 260) * np.exp(-q * 3) * 3) * np.minimum(1, q / .003), bt, .62, 0, .35)
q = np.arange(int(.06 * SR)) / SR; [add(np.sin(2 * np.pi * 1600 * q) * np.exp(-q * 120), t, .06, .1, .5) for t in (39.7, 39.9)]
ft = [c['t'] for c in d['cues'] if c['type'] == 'fact'][0]; [bell(ft + k * .16, m, .065, (-1) ** k * .4) for k, m in enumerate((70, 74, 77, 82))]
# ascent: riser, surface burst, light
q = np.arange(int(2.35 * SR)) / SR; g = (q / q[-1]) ** 2.2; r = noise(len(q)); add((.55 * bp(r, 250, 1400) + .7 * bp(r, 1200, 7000) * g + .30 * np.sin(2 * np.pi * np.cumsum(70 + 420 * g) / SR)) * g * np.minimum(1, (q[-1] - q) / .05), 46.65, .33, 0, .4)
q = np.arange(int(1.4 * SR)) / SR; add((bp(noise(len(q)), 500, 8000) * np.exp(-q * 5.5) + np.sin(2 * np.pi * (52 * q)) * np.exp(-q * 5)) * np.minimum(1, q / .004), 48.88, .34, 0, .5)
# eraser: three soft felt strokes
for k in range(3): m = int(.41 * SR); q = np.arange(m) / m; add(bp(noise(m), 260, 2300) * np.sin(np.pi * q) ** .7, d['wipe'] + .42 * k, .13, -.4 + .8 * (k % 2), .25)

# --- reverb: longer and darker underwater
def ir(sec, cut): n = int(sec * SR); q = np.arange(n) / SR; return np.stack([lp(noise(n), cut) * np.exp(-q * 6.9 / sec) * np.minimum(1, q / .012) for _ in (0, 1)], 1)
def norm(h): return h / np.sqrt((h ** 2).sum(0))
u = under[:, None]
for g, h in (((1 - u) * .5, norm(ir(.7, 5200))), (u * .75, norm(ir(4.2, 2300)))): mix += np.stack([fftconvolve(wet[:, c] * g[:, 0], h[:, c])[:N] for c in (0, 1)], 1)
mix = hp(mix.T, 24).T; mix *= ramp([(0, .0), (.02, 1), (54.0, 1), (54.2, 0)])[:, None]
rms = np.sqrt(np.mean(mix ** 2)); mix *= 10 ** (-17.5 / 20) / rms; mix = np.tanh(mix * .95) / .95; pk = np.abs(mix).max(); mix *= min(1, .89 / pk)
wavfile.write(sys.argv[2], SR, (mix * 32767).astype(np.int16)); print('peak dBFS', round(20 * np.log10(np.abs(mix).max()), 1), 'rms', round(20 * np.log10(np.sqrt(np.mean(mix ** 2))), 1))
