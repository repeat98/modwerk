#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""PE WOMP prototype (float, host only): a bendy tom, rendered to WAV.

    python3 tools/proto.py OUTDIR

The body: nine modes of a heavy circular skin at 71.3 Hz (TUN 64, note 60), harmonic, struck soft so it is dark and
round, its overtones fading fast so each hit closes like a wah. Decaying sines made by nothing but the hit, so nothing
feeds back. Its pitch bends ("womp"):

  DEP   the bend's depth: at 64 up 6 semitones, then down 10 from there; at 127 twice that. 0 bends nothing.
  GLT   the bend's time: the rise 8 ms to 0.32 s, the fall always four times as long.
  DLY   the body comes in after the transient, 0 to 200 ms later.
  DEC   the body's decay, 0.2 s to 6 s.

On top, a tom's attack (ATK its level, SNP its tone): a short band of noise and a pitched tick, one mode a few times
the body's pitch, dropping an octave in its first milliseconds. SNP raises the noise's corner and the tick's pitch.
A low thud from the same noise is always there, under ATK.

gen_tables.py imports the numbers below, so the fixed-point voice and this model share one source.
"""
import math
import os
import sys
import wave

import numpy as np

FS = 48000
F0 = 92.5 * 2 ** (-24 / 64)   # the body at note 60, TUN 64: 71.3 Hz (paulsso: TUN -24 of the 92.5 take)
OUT_GAIN = 0.693              # the body's level, set against a stock tom on the unit

# (m, n), the Bessel zero j_mn and the mode's place in the harmonic series a loaded skin's modes are tuned to
MODES = [
    (0, 1, 2.40483, 1.000), (1, 1, 3.83171, 2.000), (2, 1, 5.13562, 2.995), (0, 2, 5.52008, 3.008),
    (3, 1, 6.38016, 3.990), (1, 2, 7.01559, 4.012), (4, 1, 7.58834, 4.985), (2, 2, 8.41724, 5.004),
    (0, 3, 8.65373, 5.020),
]
BODY_HRD = 45 / 127           # the strike's contact: the corner at 10^hrd times the body's pitch, dark and round
BODY_UPPER_FADE = 1.5         # the body's overtones fade this much faster a step up: it closes like a wah
BUMP_HRD = 50 / 127           # the hit's pitch bump
BODY_POS, BODY_HEEL = 0.55, 0.75
UP, DOWN = 1.0, 20 / 12       # the bend at DEP 127, octaves: up 12 semitones, down 20 from there
NOISE_LEN, NOISE_TAU = 0.030, 0.005
THUD_FC, HP_FC = 150.0, 300.0  # the thud's corner; the attack's noise starts above HP_FC
TICK_DROP, TICK_TAU, TICK_T60 = 1.0, 0.006, 0.025   # the tick: an octave high, falling in 6 ms; gone in 25 ms
# levels against the body, set by the calibration in main() (a default hit's peak, each part on its own)
THUD_G, NOISE_G, TICK_G = 0.15, 0.41, 0.22


def bessel_j(m, x):
    s, term = 0.0, (x / 2) ** m / math.factorial(m)
    for k in range(40):
        s += term
        term *= -(x / 2) ** 2 / ((k + 1) * (k + 1 + m))
    return s


def body_modes():
    """(ratio, start level, t60 factor, extra damping in nepers a second) of the body's nine modes."""
    out = []
    for m, n, j, h in MODES:
        a = OUT_GAIN * bessel_j(m, j * BODY_POS) / (1 + (h / 10 ** BODY_HRD) ** 2)
        out.append((h, a, 1 / (1 + BODY_UPPER_FADE * (h - 1)), 0.15 * bessel_j(m, j * BODY_HEEL) ** 2 * 25))
    return out


def rise_blocks(glt):
    """The bend's rise in 32-sample blocks: GLT 0..127, 8 ms to 0.32 s (70: 60 ms); the fall 4x."""
    return max(1, int(round(0.008 * 40 ** ((max(glt, 1) - 1) / 126) * FS / 32)))


def body_delay(v):
    return 0.2 * v                             # DLY 0..1: the body 0 to 200 ms after the transient


def body_t60(dec):
    return 0.2 * 30 ** dec                     # DEC 0..1: 0.2 s to 6 s


def snap_fc(v):
    return 1000 * 12 ** v                      # SNP 0..1: the attack noise's corner, 1 kHz to 12 kHz


def tick_ratio(v):
    return 3 * 2 ** (1.5 * v)                  # SNP 0..1: the tick 3 to 8.5 times the body's pitch


def attack_gain(v):
    return v ** 1.5


def bend(t, dep, glt):
    """The pitch bend in octaves at times t (from the body's strike): UP in the rise, down DOWN in four
    times it, then held; DEP scales it."""
    tu = rise_blocks(glt) * 32 / FS
    return dep * np.where(t < tu, UP * t / tu, np.maximum(UP - DOWN * (t - tu) / (4 * tu), UP - DOWN))


def lowpass(x, fc):
    a = 1 - math.exp(-2 * math.pi * fc / FS)
    out, acc = np.zeros(len(x)), 0.0
    for j in range(len(x)):
        acc += a * (x[j] - acc)
        out[j] = acc
    return out


def hit(k, dur, rng=None):
    rng = rng or np.random.default_rng(1)
    n = int(dur * FS)
    t = np.arange(n) / FS
    vel = k.get('vel', 110) / 127.0
    f0 = F0 * 2 ** ((k.get('note', 60) - 60) / 12 + (k['tun'] - 64) / 64)
    atk, snp = attack_gain(k['atk'] / 127.0), k['snp'] / 127.0
    # the body is struck DLY after the transient, on the unit's block: its bump and bend start then
    db = int(round(body_delay(k['dly'] / 127.0) * FS / 32)) * 32
    tb = np.maximum(t - db / FS, 0)
    on = (t >= db / FS).astype(float)
    bump = 1.2 * vel * vel * (0.3 + BUMP_HRD) * np.exp(-tb / 0.03) / 12     # the tension bump, octaves
    fmul = 2 ** (bump + bend(tb, k['dep'] / 127.0, k['glt']))
    y = np.zeros(n)
    t60 = body_t60(k['dec'] / 127.0)
    for rat, a, fac, dmp in body_modes():
        f = f0 * rat
        if f * 2 ** 1.1 > 0.45 * FS:
            continue
        ph = 2 * np.pi * np.cumsum(f * fmul * on) / FS
        y += on * a * vel * np.exp(-(6.9078 / (t60 * fac) + dmp) * tb) * np.sin(ph)
    if atk > 0:
        # the tick, stepped a block at a time as on the unit
        tq = np.floor(t * FS / 32) * 32 / FS
        ft = f0 * tick_ratio(snp) * 2 ** (TICK_DROP * np.exp(-tq / TICK_TAU))
        if ft[0] < 0.45 * FS:
            y += TICK_G * atk * vel * np.exp(-6.9078 / TICK_T60 * t) * np.sin(2 * np.pi * np.cumsum(ft) / FS)
    # the strike noise: a falling burst; its lows (the thud) always, a band above HP_FC with ATK
    nb = int(NOISE_LEN * FS)
    nz = rng.uniform(-1, 1, nb) * math.sqrt(3) * np.exp(-np.arange(nb) / (NOISE_TAU * FS))
    y[:nb] += vel * (THUD_G * lowpass(nz, THUD_FC) + NOISE_G * atk * (lowpass(nz, snap_fc(snp)) - lowpass(nz, HP_FC)))
    return y


def write(path, x, normalise=True):
    peak = np.max(np.abs(x)) + 1e-12
    g = 0.7 / peak if normalise else 1.0
    y = np.int16(np.clip(np.round(x * g * 32767), -32768, 32767))
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(FS)
        w.writeframes(y.tobytes())
    print('%s  peak %.3f' % (os.path.basename(path), peak))


DEF = dict(tun=64, dep=64, atk=64, dec=70, dly=0, glt=70, snp=64, vel=110, note=60)


def seq(events, total):
    x = np.zeros(int(total * FS))
    for at, k in events:
        h = hit(k, min(4.0, total - at))
        i = int(at * FS)
        x[i:i + len(h)] += h[:len(x) - i]
    return x


def sweep(knob, values, gap, base=DEF):
    return seq([(i * gap, dict(base, **{knob: v})) for i, v in enumerate(values)], gap * len(values))


def calibrate():
    """The attack's peak on its own at ATK 127, against the body's (no attack, no bend)."""
    quiet = dict(DEF, atk=0, dep=0)
    body = np.max(np.abs(hit(quiet, 0.5)))
    att = np.max(np.abs(hit(dict(quiet, atk=127), 0.5) - hit(quiet, 0.5))) / body
    print('body peak %.3f; against it: attack %.2f (ATK 127, SNP 64)' % (body, att))


def main():
    if sys.argv[1:] == ['--calibrate']:
        return calibrate()
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    w = lambda name, x: write(os.path.join(out, name + '.wav'), x)
    five = [0, 32, 64, 96, 127]
    w('t01-attack-0-127', sweep('atk', five, 1.0))
    w('t02-depth-0-127', sweep('dep', five, 1.6, dict(DEF, dec=90)))
    w('t03-delay-0-127', sweep('dly', five, 1.2, dict(DEF, atk=100)))
    w('t04-glide-0-127', sweep('glt', five, 2.0, dict(DEF, dep=127, dec=100)))
    w('t05-snap-0-127', sweep('snp', five, 0.8, dict(DEF, atk=110)))
    w('t06-decay-0-127', sweep('dec', five, 1.6))
    w('t07-tune-0-127', sweep('tun', five, 1.0))
    w('t08-velocity', seq([(j * 0.8, dict(DEF, vel=v)) for j, v in enumerate([30, 60, 90, 110, 127])], 4.0))


if __name__ == '__main__':
    main()
