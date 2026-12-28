#!/usr/bin/env python3
"""BUS COMP render gates: engine.asm through dsp_asm and dsp_host, measured against what the
controls promise. No firmware is needed; the tools come from `npm run upstream:tools` (an octabam
checkout with `make setup`), or DSP_ASM / DSP_HOST.

Gates:
  state seeds  -> an r7 block pre-filled with garbage renders the same as a clean one
  silence      -> silence in, exact zeros out
  passthrough  -> MIX 0 is the dry signal exactly, while the compressor works
  static curve -> a steady 1 kHz tone: the output follows threshold, ratio and make-up within 0.7 dB
  ratios       -> 12 dB over the threshold gives 12 (1 - 1/RAT) dB of gain reduction for each RAT
  THRS 0 dBFS  -> no gain reduction at 0 dBFS
  SCHP         -> a 40 Hz tone pushes the compressor at most a third as hard with SCHP 150 as with OFF
  attack       -> ATK 0.1 ms reaches half its gain reduction sooner than 30 ms, 30 ms within 5..60 ms, 100 ms slower
  release      -> AUTO recovers faster after a short burst than after a long one; the notes
                  (1/32 .. a bar) follow the tempo word (twice as long at 60 BPM as at 120) and let
                  go within their length
  saturation   -> SAT 0 adds no distortion below the threshold; SAT 127 adds some when driven, and keeps
                  each channel's level when left and right are not equally loud
  LCMP         -> evens out a riff, finds a quiet or much quieter bass, never clips a hot bass itself
  LFO words    -> page-1 words with a dirty low byte (an LFO's) render the same as clean ones
  split blocks -> a 15 + 1 frame split still compresses the same, within 0.2 dB

    python3 -B sdk/octatrack/modules/bus-comp/verify.py      (needs numpy: uv run --with numpy ...)
"""
import os
import pathlib
import struct
import subprocess
import sys
import tempfile

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in (HERE, *HERE.parents) if (p / "sdk/octabam/tools/remix/schema.py").exists())
sys.path.insert(0, str(SDK / "sdk/octabam/tools"))
from runpy import run_path  # noqa: E402

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
FRAMES = 16
ORG, TABLE_AT = 0x2000, 0x3000
FS = 44100
DEFAULTS = {"THRS": 28,  # -12 dBFS, which the curve gates count from
            "RAT": 2, "ATK": 4, "REL": 6, "MKUP": 5, "SCHP": 0, "MIX": 127, "SAT": 0, "LCMP": 0}
FAILS = []


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(label)


def q23(x):
    return [max(-(1 << 23), min((1 << 23) - 1, int(round(s * (1 << 23))))) for s in x]


def knobs(**kw):
    k = dict(DEFAULTS)
    k.update(kw)
    return k


def tone(dbfs_peak, n, f=1000.0):
    return 10 ** (dbfs_peak / 20) * np.sin(2 * np.pi * f * np.arange(n) / FS)


def db(x):
    return 20 * np.log10(max(x, 1e-12))


def peak(v, last=4410):
    return float(np.max(np.abs(np.asarray(v[-last:], dtype=float)))) / (1 << 23)


def _tool(name, sub):
    env = os.environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    for base in (HERE, *HERE.parents, pathlib.Path.home() / ".cache/modwerk-upstream"):
        for root in (base, base / "sdk" / "octabam", base / "octabam"):
            p = root / "vendor/dsp56300/build/source" / sub
            if p.exists():
                return p
    sys.exit(f"[FAIL] {sub} not found: npm run upstream:tools, then make setup in that octabam checkout, "
             f"or set {name.upper()}")


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def dsp_host_render():
    dsp_asm, host = _tool("dsp_asm", "dsp_host/dsp_asm"), _tool("dsp_host", "dsp_host/dsp_host")
    K = MOD.knob_map()
    work = pathlib.Path(tempfile.mkdtemp(prefix="buscompgate_"))
    asm, blob, sym = work / "b.asm", work / "b.bin", work / "b.sym"
    asm.write_text((HERE / "engine.asm").read_text().replace("$fab1e0", f"${TABLE_AT:x}"))
    r = subprocess.run([str(dsp_asm), "-in", str(asm), "-org", f"{ORG:x}", "-out", str(blob), "-sym", str(sym)],
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    assert ORG + len(words) <= TABLE_AT, "code runs into the table"
    body = rec(0, ORG, words) + rec(0, TABLE_AT, list(MOD.dsp.ptable))
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    mems = {}
    for seed in (None, 0x5a17c3, 0x93e04b):
        junk = b""
        if seed is not None:  # garbage in the state blocks (FX1 $6100, FX2 $6200): init must clear what proc reads first
            v, ws = seed, []
            for _ in range(0x40):
                v ^= (v << 13) & 0xffffff
                v ^= v >> 17
                v ^= (v << 5) & 0xffffff
                ws.append(v & 0xffffff)
            junk = rec(1, 0x6100, ws) + rec(1, 0x6200, ws)
        mems[seed] = work / f"b{seed or 0:x}.mem"
        mems[seed].write_bytes(body + junk + struct.pack("<BII", 0xff, 0, 0))
    print(f"assembled {len(words)} words, table {len(MOD.dsp.ptable)}; "
          f"init P:{syms['init']:04x} proc P:{syms['proc']:04x}")

    def render(L, R, kn, split=0, pfrac=0, seed=None, tempo=None, fracs=("ATK", "REL"), slot=2, words=()):
        n = len(L) - len(L) % FRAMES
        src, out = work / "in.raw", work / "out.raw"
        inter = np.empty(2 * n, dtype="<i4")
        inter[0::2], inter[1::2] = L[:n], R[:n]
        src.write_bytes(inter.tobytes())
        pv = [0] * 12
        for name, v in kn.items():
            pv[K[name]] = v
        cmd = [str(host), "-mem", str(mems[seed]), "-init", f"{syms['init']:x}", "-proc", f"{syms['proc']:x}",
               "-ctx", "40,41,42", "-inst", "1", "-r7", str(slot), "-alloc", "0", "-inmask", "1", "-stereo",
               "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
               "-in", str(src), "-out", str(out), "-params", ",".join(str(v) for v in pv)]
        if split:
            cmd += ["-split", str(split)]
        if tempo:
            cmd += ["-tempo", str(tempo)]
        pw = [f"0:{o:x}={w:x}" for o, w in words]   # raw words at r6 + o
        if pfrac:
            pw += [f"0:{K[nm]:x}={((kn[nm] & 0x7f) << 16) | (pfrac << 8):x}" for nm in fracs]
        if pw:
            cmd += ["-pword", ",".join(pw)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            sys.exit(f"dsp_host failed for {kn}:\n{r.stdout}\n{r.stderr}")
        w = np.frombuffer(out.read_bytes(), dtype="<i4")
        return w[0::2][:n], w[1::2][:n]
    return render


def gr_db(render, level, kn, f=1000.0, n=FS):
    """Gain reduction (dB) of a steady tone after a second, both channels the same."""
    x = np.array(q23(tone(level, n, f)))
    L, R = render(x, x, kn)
    return db(peak(x)) - db(peak(L)), db(peak(L)) - db(peak(R))


def settle_curve(env_db, final):
    """Samples until the gain reduction (a curve in dB) first reaches half of its final value."""
    idx = np.nonzero(env_db >= final / 2)[0]
    return int(idx[0]) if len(idx) else len(env_db)


def gr_curve(L, x, hop=64):
    """Gain reduction per hop, from the ratio of block peaks (needs a steady tone)."""
    n = len(x) // hop
    xi = np.abs(np.asarray(x[:n * hop], dtype=float)).reshape(n, hop).max(1)
    yo = np.abs(np.asarray(L[:n * hop], dtype=float)).reshape(n, hop).max(1)
    return 20 * np.log10(np.maximum(xi, 1) / np.maximum(yo, 1)), hop


def lcmp(render):
    print("LCMP (the low band's own compressor; main compressor out of the way):")
    off = dict(THRS=40, MKUP=5)
    n = FS
    t = np.arange(12 * n) / FS
    rng = np.random.default_rng(3)

    def bass(levels, beat=0.25, f=50.0):
        env = np.repeat(10 ** (np.asarray(levels, dtype=float) / 20), int(beat * FS))
        env = env * np.exp(-((np.arange(len(env)) % int(beat * FS)) / FS) / 0.12)
        return env * np.sin(2 * np.pi * f * np.arange(len(env)) / FS)

    def note_peaks(v, beat=0.25):
        m = int(beat * FS)
        v = np.abs(np.asarray(v, dtype=float)) / (1 << 23)
        return np.array([10 * np.log10(max(np.mean(v[i:i + m] ** 2), 1e-18)) for i in range(0, len(v) - m + 1, m)])

    mix = 0.4 * bass([-6, -6, -14, -6] * 24) + 0.05 * rng.standard_normal(96 * int(0.25 * FS))
    x = np.array(q23(np.clip(mix, -1, 1)))
    a = render(x, x, knobs(THRS=0, RAT=3, SCHP=0, LCMP=1))
    b = render(x, x, knobs(THRS=0, RAT=3, SCHP=0, LCMP=0))
    check("SCHP OFF: LCMP ON is LCMP OFF exactly, compressing", all(np.array_equal(p, q) for p, q in zip(a, b)))

    x = np.array(q23(0.5 * np.sin(2 * np.pi * 50 * t[:8 * n])))
    a, _ = render(x, x, knobs(**off, SCHP=2, LCMP=1))
    cut = db(peak(x)) - db(peak(a))
    check("a steady bass keeps its level (within 1.5 dB: the make-up is set for notes)", abs(cut) < 1.5, f"{-cut:+.2f} dB")

    for schp in (1, 2, 4):
        x = np.array(q23(bass([-4, -4, -16, -4, -10, -4, -16, -8] * 12)))
        a, _ = render(x, x, knobs(**off, SCHP=schp, LCMP=1))
        pi, po = note_peaks(x)[48:], note_peaks(a)[48:]
        si, so = pi.max() - pi.min(), po.max() - po.min()
        check(f"SCHP {('', '60', '150', '250', '500')[schp]}: bass notes come closer together",
              so < si - 1.0, f"spread {si:.1f} dB -> {so:.1f} dB")
        nm = ('', '60', '150', '250', '500')[schp]
        b0, _ = render(x, x, knobs(**off, SCHP=schp, LCMP=0))
        m = int(0.25 * FS)
        def crest(v):
            v = np.abs(np.asarray(v, dtype=float))
            return np.mean([20 * np.log10(v[i:i + int(0.03 * FS)].max() / np.sqrt(np.mean(v[i:i + m] ** 2)))
                            for i in range(48 * m, len(v) - m, m)])
        dc = crest(a) - crest(b0)
        check(f"SCHP {nm}: notes keep their body (onset over note level up by under 0.8 dB, the 5 ms detector's lag)", dc < 0.8, f"{dc:+.2f} dB")
        check(f"SCHP {nm}: never more than 3 dB up or down", np.max(np.abs(pi - po)) < 3.3,
              f"{np.max(po - pi):+.1f} / {np.min(po - pi):+.1f} dB")
        lv = 10 * np.log10(np.mean(10 ** (po / 10)) / np.mean(10 ** (pi / 10)))
        check(f"SCHP {nm}: the bass keeps its level over the riff (within 1 dB)", abs(lv) < 1.0, f"{lv:+.2f} dB")
    hi = 0.2 * np.sin(2 * np.pi * 2000 * np.arange(len(x)) / FS)
    x = np.array(q23(bass([-4, -4, -16, -4, -10, -4, -16, -8] * 12) * 0.6 + hi))
    a, _ = render(x, x, knobs(**off, SCHP=2, LCMP=1))
    sp = lambda v: np.abs(np.fft.rfft(np.asarray(v[-32768:], dtype=float) * np.hanning(32768)))
    k = int(round(2000 * 32768 / FS))
    d = db(sp(a)[k - 2:k + 3].max() / sp(x)[k - 2:k + 3].max())
    check("the highs pass untouched while the bass is compressed (2 kHz within 0.2 dB)", abs(d) < 0.2, f"{d:+.2f} dB")

    seg = bass([-6] * 16)
    x = np.array(q23(np.concatenate([seg, np.zeros(8 * FS), seg])))
    a, _ = render(x, x, knobs(**off, SCHP=2, LCMP=1))
    pa = note_peaks(a)
    first, settled = pa[-16:-14].mean(), pa[-4:].mean()
    check("a drop after 8 s without bass is not squashed (first notes within 1 dB of later ones)",
          abs(first - settled) < 1.0, f"first {first:.1f} dBFS, settled {settled:.1f} dBFS")

    def gain(v):
        """LCMP's gain a note, dB: ON against OFF."""
        x = np.array(q23(v))
        g = (note_peaks(render(x, x, knobs(**off, SCHP=2, LCMP=1))[0])
             - note_peaks(render(x, x, knobs(**off, SCHP=2, LCMP=0))[0]))
        return g[: len(g) - len(g) % 2]  # the render drops a part block, so maybe the last note: loud, soft pairs

    # 23 Dec 2026: the running level never fell, so a bass under -30 dBFS got nothing, and one 20 dB
    # quieter than the part before it stayed 2 dB up.
    for top in (-20, -30, -36):
        g = gain(bass([top, top - 10] * 60))[-8:]
        check(f"a riff at {top} dBFS is evened out within 30 s", g[1] - g[0] > 1.0 and abs(g[0]) < 1.0,
              f"loud {g[0]:+.2f}, soft {g[1]:+.2f} dB")
    for drop in (13, 20, 30):
        g = gain(np.concatenate([bass([-4, -10] * 16), bass([-4 - drop, -10 - drop] * 70)]))[-8:]
        check(f"after a part {drop} dB louder, the quieter riff is evened out within 35 s",
              g[1] - g[0] > 1.0 and abs(g[0]) < 1.0, f"loud {g[0]:+.2f}, soft {g[1]:+.2f} dB")

    # 23 Dec 2026: x + K lo stopped at 24 bits before the gain, whatever MKUP and THRS did.
    for lev in (-3.0, -1.0, -0.1):
        x = np.array(q23(tone(lev, 6 * FS, 50.0)))
        a, _ = render(x, x, knobs(THRS=40, MKUP=0, SCHP=2, LCMP=1))
        sq = np.abs(np.fft.rfft(np.asarray(a[-FS:], dtype=float) * np.hanning(FS)))
        th = np.sqrt(sum(sq[50 * h - 2:50 * h + 3].max() ** 2 for h in range(2, 12))) / sq[48:53].max()
        check(f"a 50 Hz bass at {lev} dBFS, MKUP -5: LCMP does not clip it (THD under 0.4 %)", th < 4e-3, f"{100 * th:.2f} %")

    f40 = 15 * FS / 16384  # 40.4 Hz, on an FFT bin
    x = np.array(q23(np.clip(0.7 * np.sin(2 * np.pi * f40 * t[:10 * n]), -1, 1)))
    a, _ = render(x, x, knobs(**off, SCHP=2, LCMP=1))
    v = np.asarray(a[-16384:], dtype=float)
    spc = np.abs(np.fft.rfft(v))
    kk = 15
    fund = spc[kk]
    rest = np.sqrt(sum(spc[h * kk - 1:h * kk + 2].max() ** 2 for h in range(2, 10)))
    check("a steady 40 Hz bass, compressed, stays clean (THD under 0.4 %)", rest / fund < 4e-3, f"{100 * rest / fund:.3f} %")


def main():
    render = dsp_host_render()

    print("state seeds:")
    rng = np.random.default_rng(7)
    x = np.array(q23(0.5 * np.sin(2 * np.pi * 220 * np.arange(8192) / FS) * (rng.random(8192) > 0.3)))
    for kn in (knobs(), knobs(THRS=0, RAT=3, ATK=0, REL=6, MKUP=20, SCHP=4, MIX=64, SAT=127, LCMP=1)):
        ref = render(x, x[::-1].copy(), kn)
        for seed in (0x5a17c3, 0x93e04b):
            out = render(x, x[::-1].copy(), kn, seed=seed)
            check(f"r7 block filled from seed ${seed:06x}: same output", all(np.array_equal(a, b) for a, b in zip(ref, out)))

    print("silence:")
    z = np.zeros(4096, dtype=int)
    L, R = render(z, z, knobs(MKUP=20, SAT=127, SCHP=4, LCMP=1))
    check("silence in, zeros out", not L.any() and not R.any())
    for schp in (1, 2, 3, 4):
        for f in (30, 55, 90):
            x = tone(-1, 6 * FS, f)
            x[2 * FS + 77:] = 0
            x = np.array(q23(x))
            for r in (x, -x, 0 * x):
                L, R = render(x, r, knobs(THRS=40, MKUP=20, SCHP=schp, LCMP=1))
                worst = max(abs(L[-FS:]).max(), abs(R[-FS:]).max())
                check(f"SCHP {schp}, {f} Hz bass then silence, LCMP ON: exact zeros again", worst == 0, f"{worst} LSB")

    print("passthrough:")
    x = np.array(q23(tone(-3, 8192)))
    y = np.array(q23(tone(-9, 8192, 300)))
    L, R = render(x, y, knobs(THRS=0, RAT=3, MIX=0, SAT=127, MKUP=20))
    check("MIX 0: the dry signal exactly, compressing", np.array_equal(L, x[:len(L)]) and np.array_equal(R, y[:len(R)]))

    print("static curve (THRS -12 dBFS, RAT 4, MKUP 0, REL a bar at 120 BPM):")
    worst = 0.0
    for lev in (-36, -24, -18, -12, -6, -3, 0):
        g, lr = gr_db(render, lev, knobs(REL=5))
        want = max(0.0, lev + 12) * 0.75
        worst = max(worst, abs(g - want))
        print(f"    {lev:+4d} dBFS: gain reduction {g:5.2f} dB, wanted {want:5.2f}")
    check("the curve within 0.7 dB of threshold and ratio", worst <= 0.7, f"worst {worst:.2f} dB")

    print("ratios (0 dBFS, 12 dB over):")
    for i, r in enumerate((1.5, 2, 4, 10)):
        g, _ = gr_db(render, 0, knobs(RAT=i, REL=5))
        want = 12 * (1 - 1 / r)
        check(f"RAT {r}: {want:.1f} dB", abs(g - want) <= 0.7, f"{g:.2f} dB")

    print("make-up and threshold:")
    for j, want in ((15, 10.0), (0, -5.0), (20, 15.0)):
        g, _ = gr_db(render, -30, knobs(MKUP=j, REL=5))
        check(f"MKUP {want:+.0f} dB below the threshold", abs(-g - want) <= 0.3, f"{-g:.2f} dB")
    g, _ = gr_db(render, 0, knobs(THRS=40, REL=5))
    check("THRS 0 dBFS: no gain reduction at 0 dBFS", abs(g) <= 0.1, f"{g:.2f} dB")
    g, lr = gr_db(render, -3, knobs(RAT=3))
    check("left and right get the same gain", abs(lr) <= 0.05, f"{lr:.3f} dB")

    print("SCHP (40 Hz at -3 dBFS):")
    off, _ = gr_db(render, -3, knobs(REL=5), f=40.0)
    hp, _ = gr_db(render, -3, knobs(REL=5, SCHP=2), f=40.0)
    check("SCHP 150 pushes at most a third as hard as OFF", hp <= off / 3, f"OFF {off:.2f} dB, 150 Hz {hp:.2f} dB")
    hi, _ = gr_db(render, -3, knobs(REL=5, SCHP=2), f=2000.0)
    ref, _ = gr_db(render, -3, knobs(REL=5), f=2000.0)
    check("SCHP 150 leaves 2 kHz compression alone", abs(hi - ref) <= 0.5, f"{ref:.2f} vs {hi:.2f} dB")

    print("attack (a step from -40 to -3 dBFS, 1 kHz):")
    n = FS // 2
    sig = tone(-3, n)
    sig[: n // 4] *= 10 ** (-37 / 20)
    x = np.array(q23(sig))
    times = {}
    for i, ms in ((0, 0.1), (5, 30.0), (6, 100.0)):
        L, _ = render(x, x, knobs(ATK=i, REL=2, RAT=3))
        c, hop = gr_curve(L, x)
        after = c[(n // 4) // hop:]
        final = float(np.median(after[-50:]))
        times[ms] = settle_curve(after, final) * hop / FS * 1000
        print(f"    ATK {ms} ms: half the gain reduction after {times[ms]:.1f} ms (final {final:.1f} dB)")
    check("ATK 0.1 ms is faster than 30 ms", times[0.1] < times[30.0])
    check("ATK 30 ms takes 5..60 ms to half", 5 <= times[30.0] <= 60)
    check("ATK 100 ms (the seventh position) is slower than 30 ms, 30..200 ms to half",
          times[30.0] < times[100.0] and 30 <= times[100.0] <= 200, f"{times[100.0]:.1f} ms")

    print("release (a burst at -3 dBFS, then -30 dBFS, 1 kHz):")

    def recovery(kn, burst, tempo=None):
        m = burst + FS * 3
        s = tone(-3, m)
        s[burst:] *= 10 ** (-27 / 20)
        x = np.array(q23(s))
        L, _ = render(x, x, kn, tempo=tempo)
        c, hop = gr_curve(L, x)
        tail = c[burst // hop + 2:]
        idx = np.nonzero(tail <= 1.0)[0]
        return (idx[0] if len(idx) else len(tail)) * hop / FS * 1000

    short, long_ = recovery(knobs(REL=6, RAT=3), FS // 20), recovery(knobs(REL=6, RAT=3), FS * 2)
    check("AUTO: faster after a 50 ms burst than after 2 s", short < long_, f"{short:.0f} vs {long_:.0f} ms")
    names = ("1/32", "1/16", "1/8", "1/4", "1/2", "1BAR")
    notes = {(i, bpm): recovery(knobs(REL=i, RAT=3), FS // 2, tempo=bpm) for i in range(6) for bpm in (60, 120)}
    print("    " + ", ".join(f"{names[i]} at {bpm} BPM {t:.0f} ms" for (i, bpm), t in notes.items()))
    at120 = [notes[(i, 120)] for i in range(6)]
    check("REL 1/32 < 1/16 < ... < a bar at 120 BPM", all(a < b for a, b in zip(at120, at120[1:])))
    r = notes[(2, 60)] / notes[(2, 120)]
    check("REL 1/8 takes twice as long at 60 BPM as at 120", 1.7 <= r <= 2.3, f"x{r:.2f}")
    check("each note lets go within its length at 120 BPM",
          all(notes[(i, 120)] <= 1000 * 0.5 * 4 * b for i, b in enumerate((0.125 / 4, 0.25 / 4, 0.5 / 4, 1 / 4, 2 / 4, 1))),
          ", ".join(f"{t:.0f}" for t in at120) + " ms")
    check("no tempo word reads as 120 BPM", recovery(knobs(REL=2, RAT=3), FS // 2) == notes[(2, 120)])

    print("saturation:")

    def thd(v, f=1000.0):
        v = np.asarray(v[-8192:], dtype=float)
        sp = np.abs(np.fft.rfft(v * np.hanning(len(v))))
        k = int(round(f * len(v) / FS))
        fund = sp[k - 2:k + 3].max()
        harm = sum(sp[h * k - 2:h * k + 3].max() ** 2 for h in range(2, 8))
        return np.sqrt(harm) / fund

    x = np.array(q23(tone(-20, FS)))
    L, _ = render(x, x, knobs(THRS=40))
    check("SAT 0 below the threshold: THD under 0.05 %", thd(L) < 5e-4, f"{100 * thd(L):.4f} %")
    x = np.array(q23(tone(-6, FS)))
    L0, _ = render(x, x, knobs(THRS=40, MKUP=10))
    L1, _ = render(x, x, knobs(THRS=40, MKUP=10, SAT=127))
    check("SAT 127 adds distortion when driven", thd(L1) > 2 * thd(L0) and thd(L1) > 0.01,
          f"{100 * thd(L0):.3f} % -> {100 * thd(L1):.3f} %")

    x = np.array(q23(tone(-12, FS)))
    for sat in (64, 127):
        L, _ = render(x, x, knobs(THRS=40, SAT=sat))
        print(f"    SAT {sat} at -12 dBFS: THD {100 * thd(L):.2f} %, level {db(peak(L)) - db(peak(x)):+.2f} dB")
    L, _ = render(x, x, knobs(THRS=40, SAT=127))
    check("SAT 127 is audible at -12 dBFS (THD 2 to 8 %)", 0.02 < thd(L) < 0.08, f"{100 * thd(L):.2f} %")
    # SAT's make-up: SAT changes the tone, not the level (15 Dec 2026: SAT 127 was up to 4 dB quieter
    # with MKUP up). Band-limited noise, crest about 12 dB like a mix, at three levels into the saturator.
    rng = np.random.default_rng(7)
    nz = np.convolve(rng.standard_normal(2 * FS), np.ones(8) / 8, "same")
    nz /= np.abs(nz).max()
    rms = lambda v: np.sqrt(np.mean(np.asarray(v, float) ** 2))  # noqa: E731
    worst = 0.0
    for lvl, mk in ((-12, 5), (-6, 11), (-6, 17)):
        x = np.array(q23(nz * 10 ** (lvl / 20)))
        L0, _ = render(x, x, knobs(THRS=40, MKUP=mk))
        L1, _ = render(x, x, knobs(THRS=40, MKUP=mk, SAT=127))
        k = len(L0) // 4
        worst = max(worst, abs(db(rms(L1[k:])) - db(rms(L0[k:]))))
    check("SAT 127 keeps the level: RMS within 1 dB of SAT 0 (noise, MKUP 0 to +12)", worst < 1.0,
          f"worst {worst:.2f} dB")
    # Each channel's own level (23 Dec 2026: one make-up from the left moved the image up to 4 dB).
    for la, ra in ((0.7, 0.07), (0.07, 0.7), (0.7, 0.35), (0.35, 0.7), (0.7, 0.0)):
        xl, xr = np.array(q23(tone(db(la), FS))), np.array(q23(tone(db(ra), FS)))
        for sat in (40, 127):
            a, b = render(xl, xr, knobs(THRS=40)), render(xl, xr, knobs(THRS=40, SAT=sat))
            d = [db(rms(q[FS // 2:])) - db(rms(p[FS // 2:])) for p, q in zip(a, b)]
            check(f"SAT {sat}, left {db(la):.0f} / right {db(ra):.0f} dBFS: both levels kept (within 1 dB)",
                  max(map(abs, d)) < 1.0, f"L {d[0]:+.2f} R {d[1]:+.2f} dB")

    # The low end passes clean (15 Dec 2026: the kick and bass lost their weight at SAT 127):
    # a 50 Hz tone at -6 dBFS into the saturator stays far cleaner than 1 kHz at the same level.
    x50 = np.array(q23(tone(-6, FS, 50.0)))
    L5, _ = render(x50, x50, knobs(THRS=40, SAT=127))
    x1k = np.array(q23(tone(-6, FS)))
    L1k, _ = render(x1k, x1k, knobs(THRS=40, SAT=127))
    t50, t1k = thd(L5, 50.0), thd(L1k)
    check("SAT 127 leaves 50 Hz far cleaner than 1 kHz (THD under a quarter)", t50 < t1k / 4,
          f"50 Hz {100 * t50:.2f} %, 1 kHz {100 * t1k:.2f} %")

    lcmp(render)

    print("LFO words and split blocks:")
    x = np.array(q23(tone(-3, 16384)))
    kn = knobs(THRS=10, RAT=3, ATK=2, REL=2)
    clean = render(x, x, kn)
    dirty = render(x, x, kn, pfrac=0x5a)
    check("ATK and REL words with a dirty low byte render the same", all(np.array_equal(a, b) for a, b in zip(clean, dirty)))
    sp = render(x, x, kn, split=15)
    d = abs(db(peak(clean[0])) - db(peak(sp[0])))
    check("a 15 + 1 frame split compresses the same", d <= 0.2, f"{d:.3f} dB")

    # An LFO or a scene sends values past a knob's last one: MKUP stays at +15 dB.
    x = q23(tone(-20, FS // 4)); ref = render(x, x, knobs(THRS=40, MKUP=20))
    check("MKUP past its last value stays at +15 dB",
          all(np.array_equal(ref[0], render(x, x, knobs(THRS=40, MKUP=v))[0]) for v in (21, 35, 64, 127)))

    # Under an LFO the word carries a fraction (bits 8-15): MKUP follows it, so it moves without 1 dB steps.
    mk = lambda v, f=0: render(x, x, knobs(THRS=40, MKUP=v), pfrac=f, fracs=("MKUP",))[0]
    for v in (0, 9, 19):
        g = [db(peak(mk(v, f)) / peak(mk(v))) for f in (0x01, 0x40, 0x80, 0xc0, 0xff)]
        e = max(abs(a - f / 256) for a, f in zip(g, (0x01, 0x40, 0x80, 0xc0, 0xff)))
        check(f"MKUP {v - 5:+d} dB and a fraction: the gain follows it within 0.02 dB", e <= 0.02, f"{e:.4f} dB off")
    check("MKUP's last value with a fraction stays at +15 dB",
          all(np.array_equal(ref[0], mk(v, f)) for v, f in ((20, 1), (20, 0xff), (127, 0xff))))

    # THRS the same way: between two whole dB the reduction lies between theirs, and 40 (0 dB) is its end.
    th = lambda v, f=0: db(peak(render(x, x, knobs(THRS=v, RAT=3, ATK=0, REL=0), pfrac=f, fracs=("THRS",))[0]))
    for v in (0, 10):
        a, b = th(v), th(v + 1); e = max(abs(th(v, f) - (a + (b - a) * f / 256)) for f in (0x01, 0x40, 0x80, 0xc0, 0xff))
        check(f"THRS {v - 40} dB and a fraction: the gain follows it within 0.02 dB", e <= 0.02 and b - a > 0.5, f"{e:.4f} dB off")
    y = q23(tone(-0.1, FS // 4)); ref = render(y, y, knobs(THRS=40, RAT=3))
    check("THRS past its last value stays at 0 dB", all(np.array_equal(ref[0], render(
        y, y, knobs(THRS=v, RAT=3), pfrac=f, fracs=("THRS",))[0]) for v, f in ((40, 0xff), (41, 0), (127, 0xff))))

    print("the project tempo, in both slots:")
    burst = q23(tone(-6, 4 * FS) * np.where(np.arange(4 * FS) < FS, 1, 0.1))
    t24 = lambda bpm: int(bpm * 24) << 8
    for rel in (0, 3, 5):
        kn = knobs(THRS=10, RAT=3, ATK=0, REL=rel)
        for bpm in (60, 137, 240):
            two = render(burst, burst, kn, slot=2, tempo=bpm)
            # FX1: its tempo word, and at FX2's place another track value that must not matter
            for pos in (1, 4, 10):
                one = render(burst, burst, kn, slot=pos, words=((0x19, t24(bpm)), (0x13, 0x7f4000)))
                check(f"REL {rel} at {bpm} BPM: FX1 (block {pos}) is FX2 exactly", all(np.array_equal(a, b) for a, b in zip(one, two)))
        a, b = (render(burst, burst, kn, slot=2, tempo=v)[0] for v in (60, 240))
        check(f"REL {rel}: 60 and 240 BPM differ", not np.array_equal(a, b))

    if FAILS:
        sys.exit(f"[FAIL] bus-comp verify: {len(FAILS)} gate(s) failed")
    print("bus-comp verify: all gates pass")


if __name__ == "__main__":
    main()
