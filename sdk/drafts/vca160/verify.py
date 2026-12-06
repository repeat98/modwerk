#!/usr/bin/env python3
"""VCA160 render gates: vca160.asm assembled and run in dsp_host, held to vca160_ref.fixed() bit for bit, and the
model held to the 1976 unit's published numbers.

    python3 -B verify.py                 (needs the DSP tools: npm run upstream:tools; under a minute)

Ported from octabam's tools/verify/verify_vca160.py (ad1523f2, upstream/tools/verify/) onto Modwerk's shared harness
(sdk/octatrack/tools/dsp_gate.py). No firmware is read: the image is synthetic. The key bus is planted in Y as the
base's tap leaves it (a seed mark, a counter, 32 words a track; as VCA Comp's and RINGMOD SC's gates plant it); nothing
here runs the tap itself. What this cannot see: the composed image, the real dispatcher, the panel and the sound on a
unit.

Gates:
  1 decodes   every instruction as written, signed products only, no rep, no label a prefix of another, state
              inside X:(r7+$00..$0b)
  2 bit-exact defaults, every knob at its ends, the OVER knee, a split block, LFO-dirty page words, two stereo
              renders (L != R), knob automation, garbage state before init, two seeds; KEY from this core's bus and
              from the other core's window (both halves, every generation step), every KEY T1-T8 on eight slots
              that all differ, KEY out of range, KEY with a split, and a key bus with no seed mark (KEY acts as OFF)
  3 passthroughs below threshold at OUT 0 dB, and MIX 0, exact
  4 the unit   attack (63 %) for 10 / 20 / 30 dB over threshold near 15 / 5 / 3 ms; release near 125 dB/s
  5 ratios     2:1, 4:1, 120:1 and -1:1 on a steady tone
  6 the key    a -6 dBFS key ducks a quiet tone by the float law's amount
  7 silence    silence in, exact zeros out
"""
import importlib.util
import math
import pathlib
import re
import sys

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent


def _library():
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


ROOT = _library()
sys.path.insert(0, str(ROOT / "sdk/octatrack/tools"))
sys.path.insert(0, str(ROOT / "sdk/octabam/tools"))
import dsp_gate as G  # noqa: E402

_spec = importlib.util.spec_from_file_location("vca160_ref", HERE / "vca160_ref.py")
REF = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(REF)

SOURCE = HERE / "vca160.asm"
TABLE_AT = 0x3000
STATE_LAST = 0x0b
FRAMES = 16
FS = int(REF.FS)
NAMES = ("THRS", "RATI", "OUT", "KEY", "MIX", "KNEE")
DEFAULTS = {"THRS": 96, "RATI": 50, "OUT": 64, "KEY": 0, "MIX": 127, "KNEE": 0}


def knobs(**kw):
    k = dict(DEFAULTS)
    k.update(kw)
    return k


def row(k):
    """The twelve slots: page 1 THRS RATI OUT KEY MIX, page 2 slot 6 KNEE (x:(r6+$c))."""
    return (k["THRS"], k["RATI"], k["OUT"], k["KEY"], k["MIX"], 0, k["KNEE"], 0, 0, 0, 0, 0)


def bus(track, counter, pattern, key=None):
    """Y words as the base's key bus leaves them for a reader on `track` (X:$420): the seed mark, the counter, every
    slot of this core's bus and of both windows silent, and `pattern` (32 words) only in the slot the reader contract
    names for KEY `key` (T1..T8)."""
    y = {}
    half = (track & 4) << 13
    y[0x3bdfe - half], y[0x3bdff - half] = 0x010000, counter
    for i in range(0x200):
        y[0x7e00 + i] = y[0x33e00 + i] = y[0x3be00 + i] = 0
    if key is not None:
        y.update(slot_words(track, counter, key, pattern))
    return y


def slot_words(track, counter, key, pattern):
    k = key - 1
    if (k & 4) == (track & 4):
        slot = 0x7e00 + k * 0x40
    else:
        slot = (0x33e00 if track < 4 else 0x3be00) + ((k & 3) * 4 + (counter + 2) % 4) * 0x20
    return {slot + i: w for i, w in enumerate(pattern)}


def records(y):
    out, keys = [], sorted(y)
    start = prev = keys[0]
    for a in keys[1:] + [None]:
        if a != prev + 1:
            out.append((G.Y, start, [y[k] & 0xffffff for k in range(start, prev + 1)]))
            start = a
        prev = a
    return out


def q23(x):
    return [max(-(1 << 23), min((1 << 23) - 1, int(round(s * (1 << 23))))) for s in x]


def tone(level_dbfs_rms, n, f=1000.0):
    t = np.arange(n) / FS
    return math.sqrt(2) * 10 ** (level_dbfs_rms / 20) * np.sin(2 * np.pi * f * t)


def level_db(x):
    x = np.asarray(x, float) / (1 << 23)
    return 10 * np.log10(max(np.mean(x ** 2), 1e-30))


def env_db(x, period):
    x = np.asarray(x, float) / (1 << 23)
    return 10 * np.log10(np.maximum(np.convolve(x ** 2, np.ones(period) / period, "same"), 1e-30))


def main():
    G.require_tools(HERE)
    gate = G.Gates("vca160")
    with G.workdir("vca160-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work, replace={"$fab1e0": f"${TABLE_AT:x}"})
        table = [(G.P, TABLE_AT, list(REF.M.PTABLE))]

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1", "x0,x0"))
        gate("1 decodes as written: signed products, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate(f"1 state inside X:(r7+$00..${STATE_LAST:02x})", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        def render(left, kn, right=None, y=None, track=0, **kw):
            """One instance; kn a knob dict, or {block: knob dict} automation."""
            image = asm.image(extra=table + (records(y) if y else []), x={0x420: track})
            rows = {b: row(k) for b, k in kn.items()} if isinstance(next(iter(kn)), int) else None
            inst = G.Instance(left, right, knobs=() if rows else row(kn), rows=rows)
            r = G.run(asm, [inst], image=image, split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"))
            return r.outputs[0]

        def model(left, kn, right=None, key=None, frac=0):
            n = len(left) - len(left) % FRAMES
            blocks = n // FRAMES
            if isinstance(next(iter(kn)), int):
                at, words = sorted(kn), []
                for b in range(blocks):
                    words.append(REF.page_words(**kn[max(a for a in at if a <= b)]))
            else:
                words = REF.page_words(**kn, frac=frac)
            right = left if right is None else right
            mL, mR, _ = REF.fixed(left[:n], right[:n], words, [key] * blocks if key is not None else None)
            return mL, mR

        def same(name, left, kn, right=None, y=None, track=0, key=None, frac=0, **kw):
            got = render(left, kn, right, y, track, **kw)
            want = model(left, kn, right, key, frac)
            n = len(want[0])
            gate.same(name, (got[0][:n], got[1][:n]), want)
            return got

        # 2. bit for bit
        rng = np.random.default_rng(3)
        N = FRAMES * 600
        noise = q23(rng.uniform(-0.9, 0.9, N))
        sine = q23(0.6 * np.sin(2 * np.pi * 110 * np.arange(N) / FS))
        same("2 defaults, noise", noise, knobs())
        same("2 THRS 0 RATI 127 OUT 127 KNEE OVER, sine", sine, knobs(THRS=0, RATI=127, OUT=127, KNEE=1))
        same("2 THRS 127 RATI 0 OUT 0 MIX 1, noise", noise, knobs(THRS=127, RATI=0, OUT=0, MIX=1))
        same("2 RATI 110 MIX 70, noise, split 5", noise, knobs(THRS=60, RATI=110, MIX=70), split=5)
        dirty_kn = knobs(THRS=50, RATI=80, OUT=70)
        same("2 LFO-dirty page words ($a5), noise", noise, dirty_kn, frac=0xA5,
             pwords=[(0, s, ((dirty_kn[nm] & 0x7f) << 16) | (0xA5 << 8)) for s, nm in enumerate(NAMES[:5])])
        same("2 stereo: noise L, sine R, compressing", noise, knobs(THRS=50, RATI=90), right=sine)
        auto = {0: knobs(), 100: knobs(THRS=0, RATI=127, KNEE=1), 200: knobs(OUT=0, MIX=40), 300: knobs(RATI=110)}
        same("2 knob automation", noise, auto)
        same("2 garbage state before init", noise, auto, dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(noise, sine, knobs=row(knobs(THRS=30, RATI=100)))], extra=table, x={0x420: 0})

        # the key bus: a loud pattern keys a quiet track
        pattern = [round(0.9 * G.Q * (1 if (i // 2) % 8 < 4 else -1)) for i in range(32)]
        quiet = q23(0.2 * np.sin(2 * np.pi * 330 * np.arange(N) / FS))
        for name, track, key, counter in (("this core's bus (T1 keyed by T2)", 0, 2, 1),
                                          ("the other core's window (T1 keyed by T6)", 0, 6, 3),
                                          ("the other core's window (T7 keyed by T3)", 6, 3, 2),
                                          ("the other core's window (T8 keyed by T1, counter 0)", 7, 1, 0),
                                          ("this core's bus (T5 keyed by T8)", 4, 8, 0)):
            kn = knobs(THRS=40, RATI=100, KEY=key)
            got = same(f"2 KEY from {name}", quiet, kn, y=bus(track, counter, pattern, key), track=track, key=pattern)
            gate(f"2 KEY from {name}: the key pushes the track down", got[0] != quiet[:len(got[0])])
        same("2 KEY T7 KNEE OVER, sine", sine, knobs(THRS=40, RATI=90, KEY=7, KNEE=1),
             y=bus(1, 2, pattern, 7), track=1, key=pattern)
        same("2 KEY 100 (out of range: OFF), sine", sine, knobs(THRS=40, RATI=90, KEY=100),
             y=bus(0, 1, pattern, 1), track=0)
        # every KEY on a bus whose eight slots all differ: reading the wrong track's slot fails here
        track, counter = 2, 3
        y = bus(track, counter, pattern)
        slots = {}
        for k in range(1, 9):
            words = [((0x030000 + 0x0b0000 * k) if i % 2 else -(0x020000 + 0x090000 * k)) for i in range(32)]
            slots[k] = words
            y.update(slot_words(track, counter, k, words))
        for k in range(1, 9):
            same(f"2 KEY T{k}, eight different slots, sine", sine, knobs(THRS=40, RATI=100, KEY=k),
                 y=y, track=track, key=slots[k])
        same("2 stereo: sine L, noise R, KEY T3, KNEE OVER", sine, knobs(THRS=40, RATI=100, KEY=3, KNEE=1),
             right=noise, y=y, track=track, key=slots[3])
        same("2 KEY T6 with a trig split every block", quiet, knobs(THRS=80, RATI=100, KEY=6),
             y=bus(0, 1, pattern, 6), track=0, key=pattern, split=5)
        dead = bus(0, 1, pattern, 6)
        dead[0x3bdfe] = 0x010001
        same("2 a key bus with no seed mark: KEY acts as OFF", quiet, knobs(THRS=80, RATI=100, KEY=6),
             y=dead, track=0, key=None)
        dead = bus(0, 4, pattern, 6)
        same("2 a key bus with a counter out of 0..3: KEY acts as OFF", quiet, knobs(THRS=80, RATI=100, KEY=6),
             y=dead, track=0, key=None)

        # 3. passthroughs
        q = q23(tone(-40, N))
        L, R = render(q, knobs(THRS=127, OUT=64))
        gate("3 below threshold, OUT 0 dB: exact", L == q[:len(L)] and R == q[:len(R)])
        L, R = render(noise, knobs(MIX=0, THRS=0, RATI=127, OUT=127))
        gate("3 MIX 0: exact with every other knob at an extreme", L == noise[:len(L)] and R == noise[:len(R)])

        # 4. the unit's published attack and release
        T = REF.threshold_db(30)
        n = FRAMES * 1500
        t = np.arange(n) / FS
        a0 = math.sqrt(2) * 10 ** (T / 20)
        for X, lo, hi, want in ((10, 10.0, 22.0, 15), (20, 3.5, 9.0, 5), (30, 2.0, 4.5, 3)):
            xq = q23(np.where(t < 0.2, a0, a0 * 10 ** (X / 20)) * np.sin(2 * np.pi * 1000 * t))
            L, _ = render(xq, knobs(THRS=30, RATI=100))
            g = env_db(L, 44) - env_db(xq[:len(L)], 44)
            i0 = int(0.2 * FS)
            gfin = float(np.median(g[i0 + int(0.25 * FS):i0 + int(0.3 * FS)]))
            ms = int(np.argmax(g[i0:] <= 0.632 * gfin)) / FS * 1e3
            gate(f"4 attack, {X} dB over threshold at 120:1: 63 % of {gfin:.1f} dB in {ms:.1f} ms (published: {want} ms)",
                 lo <= ms <= hi)
        xq = q23(np.where(t < 0.3, a0 * 10 ** (25 / 20), a0 * 10 ** (-5 / 20)) * np.sin(2 * np.pi * 1000 * t))
        L, _ = render(xq, knobs(THRS=30, RATI=100))
        g = env_db(L, 44) - env_db(xq[:len(L)], 44)
        i0 = int(0.3 * FS)
        seg = g[i0 + 200:i0 + int(0.12 * FS)]
        idx = np.nonzero((seg < -3) & (seg > -20))[0]
        rate = float(np.polyfit(idx / FS, seg[idx], 1)[0])
        gate(f"4 release: {rate:.0f} dB/s (published: 125 dB/s)", 110 <= rate <= 140)

        # 5. ratios: a 1 kHz tone 10 dB over THRS 76
        T = REF.threshold_db(76)
        xq = q23(tone(T + 10, FRAMES * 1500))
        for rati, name, want in ((50, "2:1", 5.0), (75, "4:1", 2.6), (100, "120:1", 0.1), (127, "-1:1", -10.0)):
            L, _ = render(xq, knobs(THRS=76, RATI=rati))
            o = level_db(L[-8000:]) - T
            gate(f"5 RATI {rati} ({name}): +10 dB in -> {o:+.2f} dB out (want {want:+.1f})", abs(o - want) < 0.3)

        # 6. the key's law: a steady -6 dBFS key (mean square 1/4) ducks a -30 dBFS tone
        half = [0x400000 if i % 2 else -0x400000 for i in range(32)]
        xq = q23(tone(-30, FRAMES * 1500))
        L, _ = render(xq, knobs(THRS=64, RATI=100, KEY=1), y=bus(0, 1, half, 1), track=0)
        duck = level_db(L[-8000:]) - level_db(xq[-8000:])
        ref = REF.VCA160(THRS=64, RATI=100)
        ref.S = REF.tap(half) / (1 << 23)
        want = ref.gain_db(ref.S)
        gate(f"6 KEY T1, a -6 dBFS key: a -30 dBFS tone ducked {duck:+.2f} dB (the law: {want:+.2f})",
             abs(duck - want) < 0.3)
        L, R = render(xq, knobs(THRS=64, RATI=100, KEY=2), y=bus(0, 1, half, 1), track=0)
        gate("6 KEY T2, a silent slot: no ducking", L == xq[:len(L)] and R == xq[:len(R)])

        # 7. silence
        z = [0] * (FRAMES * 300)
        L, R = render(z, knobs(THRS=0, RATI=127, OUT=127))
        gate("7 silence in -> exact zeros out", not any(L + R))

        r = G.run(asm, [G.Instance(noise, sine, knobs=row(knobs(THRS=0, RATI=127, OUT=127, KEY=5, KNEE=1)))],
                  image=asm.image(extra=table + records(bus(0, 1, pattern, 5)), x={0x420: 0}))
        print(f"[INFO] cycle meter at the dearest setting (KEY T5 from the window): {r.meter} executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
