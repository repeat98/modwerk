#!/usr/bin/env python3
"""RINGBANK render gates (octabam resonator @ fb2e2766, LIM subst).

    python3 verify.py            (from anywhere; needs a built vendor tree)

No firmware is read. ringbank.asm is assembled with dsp_asm at P:0x2000,
the manifest's P table at P:0x3000, and the peak limiter substitution applied
as the USB package build does. dsp_host runs one or more instances from a
synthetic memory image. What this cannot see: the composed image, placement
next to stock effects, the panel and sound on a unit.
"""
import math
import os
import pathlib
import struct
import subprocess
import sys
import tempfile
from runpy import run_path

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in (HERE, *HERE.parents) if (p / "sdk/octabam/tools/remix/schema.py").exists())
sys.path.insert(0, str(SDK / "sdk/octabam/tools"))
sys.path.insert(0, str(HERE))
MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
K = MOD.knob_map()
DEFAULTS = [(p.default or 0) for p in MOD.params]
PTABLE = list(MOD.dsp.ptable)
ORG, TABLE_AT = 0x2000, 0x3000
FRAMES = 16
FS = 44100.0
RAIL = 1 << 23


def _tool(name, sub):
    env = os.environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    roots = [HERE, *HERE.parents, pathlib.Path.home() / ".cache/modwerk-upstream"]
    for base in roots:
        for root in (base, base / "sdk" / "octabam", base / "octabam"):
            p = root / "vendor/dsp56300/build/source" / sub
            if p.exists():
                return p
    sys.exit(f"[FAIL] {sub} not found: build the vendor tree or set {name.upper()}")


DSP_ASM = _tool("dsp_asm", "dsp_host/dsp_asm")
DSP_HOST = _tool("dsp_host", "dsp_host/dsp_host")


def assemble(work):
    text = MOD.dsp.source_for("A", (HERE / "ringbank.asm").read_text())
    text = text.replace("$fab1e0", f"${TABLE_AT:x}")
    asm, blob, sym = work / "r.asm", work / "r.bin", work / "r.sym"
    asm.write_text(text)
    r = subprocess.run([str(DSP_ASM), "-in", str(asm), "-org", f"{ORG:x}",
                        "-out", str(blob), "-sym", str(sym)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    return blob, words, syms


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def write_mem(words, path):
    body = rec(0, ORG, words) + rec(0, TABLE_AT, PTABLE) + rec(0, 0x40, [0, 0, 0, 0])
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    path.write_bytes(body + struct.pack("<BII", 0xff, 0, 0))


def params(**kw):
    v = list(DEFAULTS)
    for name, val in kw.items():
        v[K[name]] = val
    return v


def render(work, mem, syms, samples, fx2=False, inst=1, right_samples=None, schedules=(),
           track_state=(), **kw):
    n = len(samples) - len(samples) % FRAMES
    src, out = work / "in.raw", work / "out.raw"
    words = samples[:n] if right_samples is None else [
        v for pair in zip(samples[:n], right_samples[:n]) for v in pair]
    src.write_bytes(b"".join(struct.pack("<i", m) for m in words))
    pcsv = ",".join(str(x) for x in params(**kw))
    if fx2:
        r7 = ",".join(str(2 + 3 * k) for k in range(inst))
        alloc = ",".join(str(2 * k) for k in range(inst))
    else:
        r7 = ",".join(str(1 + 3 * k) for k in range(inst))
        alloc = ",".join(str(2 * k) for k in range(inst))
    cmd = [str(DSP_HOST), "-mem", str(mem),
           "-init", ",".join(f"{syms['init']:x}" for _ in range(inst)),
           "-proc", ",".join(f"{syms['proc']:x}" for _ in range(inst)),
           "-ctx", "40,41,42", "-inst", str(inst), "-r7", r7, "-alloc", alloc,
           "-audioidx", ",".join(str(k) for k in range(inst)),
           "-inmask", str((1 << inst) - 1),
           "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
           "-in", str(src), "-out", str(out)]
    if right_samples is not None:
        cmd += ["-stereo"]
    for _ in range(inst):
        cmd += ["-params", pcsv]
    for event in schedules:
        cmd += ["-sched", event]
    track = work / "track.txt"
    if track_state:
        cmd += ["-track", ",".join(f"{off:x}" for off in track_state),
                "-trackout", str(track)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"dsp_host failed:\n{r.stdout}\n{r.stderr}")
    outs = []
    for k in range(inst):
        p = out if k == 0 else pathlib.Path(f"{out}.i{k}")
        w = struct.unpack(f"<{len(p.read_bytes()) // 4}i", p.read_bytes())
        outs.append((list(w[0::2])[:n], list(w[1::2])[:n]))
        if k:
            p.unlink(missing_ok=True)
    if track_state:
        rows = [[int(value) for value in line.split()[1:]]
                for line in track.read_text().splitlines()]
        return (outs[0] if inst == 1 else outs), rows
    return outs[0] if inst == 1 else outs


def main():
    work = pathlib.Path(tempfile.mkdtemp(prefix="ringbank-verify-"))
    _, words, syms = assemble(work)
    mem = work / "r.mem"
    write_mem(words, mem)
    print(f"assembled {len(words)} words, table {len(PTABLE)}; init P:{syms['init']:04x} proc P:{syms['proc']:04x}")

    fails = []

    def check(label, ok):
        print(f"  [{'PASS' if ok else 'FAIL'}] {label}")
        if not ok:
            fails.append(label)

    check("PIT1-PIT4 main page, GN1-GN4 FX SETUP",
          tuple(K[k] for k in ("PIT1", "PIT2", "PIT3", "PIT4")) == tuple(range(4))
          and tuple(K[k] for k in ("GN1", "GN2", "GN3", "GN4")) == tuple(range(6, 10)))

    mapping_values = {
        "PIT1": 17, "PIT2": 39, "PIT3": 71, "PIT4": 103,
        "DECY": 29, "MIX": 53,
        "GN1": 11, "GN2": 37, "GN3": 67, "GN4": 97,
        "SCAL": 23, "LIM": 109,
    }
    # f and the gain of each band sit side by side; MIX and the excitation stay in registers and are heard below
    track_offsets = (0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x29)
    _, mapped = render(work, mem, syms, [0] * FRAMES, track_state=track_offsets, **mapping_values)
    got = mapped[-1]

    def q23(value):
        value = value & 0xFFFFFF
        return value if value < 0x800000 else value - 0x1000000

    def table(base, knob):
        lo, hi = PTABLE[base + (knob >> 2)], PTABLE[base + (knob >> 2) + 1]
        return lo + (hi - lo) * (knob & 3) // 4

    state_expectations = {
        "DECY damping": (0x30, table(33, 127 - mapping_values["DECY"])),
        "GN1": (0x33, q23(mapping_values["GN1"] << 16)),
        "GN2": (0x35, q23(mapping_values["GN2"] << 16)),
        "GN3": (0x37, q23(mapping_values["GN3"] << 16)),
        "GN4": (0x39, q23(mapping_values["GN4"] << 16)),
        "SCAL": (0x31, round((70 / 127) * (mapping_values["SCAL"] / 128) * (1 << 23))),
        "PIT1": (0x32, table(0, mapping_values["PIT1"])),
        "PIT2": (0x34, table(0, mapping_values["PIT2"])),
        "PIT3": (0x36, table(0, mapping_values["PIT3"])),
        "PIT4": (0x38, table(0, mapping_values["PIT4"])),
        "LIM ceiling threshold": (0x29,
                                  q23(0x600000 - (mapping_values["LIM"]
                                                 * round(0.65 * (1 << 23))
                                                 // 128))),
    }
    for label, (offset, expected) in state_expectations.items():
        actual = got[track_offsets.index(offset)]
        check(f"mapped {label} = 0x{expected:06x} (got 0x{actual:06x})",
              abs(actual - expected) <= 1
              if label in ("SCAL", "LIM ceiling threshold") else actual == expected)

    # MIX with the bands muted leaves dry*(1 - MIX)
    level, mix = 0x400000, mapping_values["MIX"] << 16
    left, right = render(work, mem, syms, [level] * FRAMES, MIX=mapping_values["MIX"], GN1=0, GN2=0, GN3=0, GN4=0)
    check(f"mapped MIX = 0x{mix:06x} (dry {level} heard as {left[0]})",
          all(abs(v - (level - (level * mix >> 23))) <= 1 for v in left + right))
    # a last sample under the edge detector's 0.02 enters the bands at 1 - DECY: band = f * excitation * x
    x, f = 0x028000, PTABLE[32 - 1] + (PTABLE[32] - PTABLE[32 - 1]) * 3 // 4
    exc = 0x7fffff - (mapping_values["DECY"] << 16)
    _, driven = render(work, mem, syms, [0] * (FRAMES - 1) + [x], track_state=(0x02, 0x0b),
                       **{**mapping_values, "PIT1": 127})
    want = (x * exc >> 23) * f >> 23
    check(f"mapped DECY excitation = 0x{exc:06x} (band {driven[-1]}, expected {want})",
          all(abs(v - want) <= 1 for v in driven[-1]))

    damp = [word / RAIL for word in MOD.dsp.ptable[33:66]]
    check(f"DECY top has fine steps ({damp[1] / damp[0]:.4f} damping ratio < 1.01)",
          1.0 < damp[1] / damp[0] < 1.01)

    scale_curve = MOD.dsp.ptable[66:]
    check("SCAL smooth curve endpoints (0 mute, 127 = former 70)",
          len(scale_curve) == 33 and scale_curve[0] == 0
          and scale_curve[-1] == round((70 / 127) * (1 << 23))
          and all(a < b for a, b in zip(scale_curve, scale_curve[1:])))

    def tone(hz, n, amp=0.35):
        return [int(amp * (1 << 23) * math.sin(2 * math.pi * hz * i / FS))
                for i in range(n)]

  # bind render for peak_limiter_gate and bodies below
    def do_render(samples, fx2=False, inst=1, right_samples=None, schedules=(),
                  track_state=(), **kw):
        return render(work, mem, syms, samples, fx2=fx2, inst=inst,
                      right_samples=right_samples, schedules=schedules,
                      track_state=track_state, **kw)

    N = 8192
    ramp = [int((i * 2 * (1 << 23) // 4096) - (1 << 23)) for i in range(4096)]

    L, R = do_render(ramp, MIX=0, PIT1=40, PIT2=60, PIT3=80, PIT4=100, DECY=40)
    check("MIX 0 bit-exact", L == ramp[:len(L)] and R == ramp[:len(R)])

    hit = [0] * 64 + [int(0.5 * (1 << 23))] + [0] * (N - 65)
    Lh, _ = do_render(hit, MIX=127, PIT1=50, PIT2=64, PIT3=80, PIT4=96, DECY=127)
    early = sum(abs(x) for x in Lh[65:65 + 512])
    late = sum(abs(x) for x in Lh[65 + 2000:65 + 4000])
    check(f"post-hit EARLY energy ({early})", early > 100_000)
    ratio = (late / early) if early else 0.0
    check(f"RING not EQ: late/early={ratio:.3f} (need >0.15)", ratio > 0.15)
    check(f"late tail still loud ({late})", late > 50_000)

    Lh_lo, _ = do_render(hit, MIX=127, PIT1=50, PIT2=64, PIT3=80, PIT4=96, DECY=10)
    late_lo = sum(abs(x) for x in Lh_lo[65 + 2000:65 + 4000])
    check(f"DECY127 rings longer than DECY10 ({late} > {late_lo})", late > late_lo * 2)

    off = tone(3000, N)
    Lmix, _ = do_render(off, MIX=127, PIT1=40, PIT2=50, PIT3=60, PIT4=70, DECY=127)

    def _corr(a, b):
        n = len(a)
        ma, mb = sum(a) / n, sum(b) / n
        num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
        da = sum((x - ma) ** 2 for x in a) ** 0.5
        db = sum((y - mb) ** 2 for y in b) ** 0.5
        return abs(num / (da * db)) if da * db else 0.0

    r_dry = _corr(Lmix[2048:4096], off[2048:4096])
    check(f"no dry track DECY127 corr={r_dry:.3f} (need <0.40)", r_dry < 0.40)

    ton = tone(500, N)
    Lon, _ = do_render(ton, MIX=127, PIT1=70, PIT2=70, PIT3=70, PIT4=70,
                       GN1=64, GN2=64, GN3=64, GN4=64, DECY=64)
    Loff, _ = do_render(tone(3000, N), MIX=127, PIT1=70, PIT2=70, PIT3=70, PIT4=70,
                         GN1=64, GN2=64, GN3=64, GN4=64, DECY=64)
    e_on = sum(abs(x) for x in Lon[512:])
    e_off = sum(abs(x) for x in Loff[512:])
    dry_e = sum(abs(x) for x in ton[512:])
    check(f"BP selects ({e_on} > {e_off})", e_on > e_off * 1.25)
    check(f"wet loud vs dry on pitch ({e_on} vs {dry_e})", e_on > dry_e * 0.25)

    move_frames = FRAMES * 256
    move_tone = tone(500, move_frames, amp=0.30)
    Lmove, _ = do_render(move_tone, MIX=0, LIM=127, schedules=("128:0:11=0",))
    move_at = 128 * FRAMES
    edge = abs(Lmove[move_at] - Lmove[move_at - 1])
    nearby = max(abs(Lmove[i] - Lmove[i - 1])
                 for i in range(move_at - 64, move_at - 1))
    check(f"LIM to 0 releases without a click ({edge} <= 2x {nearby})",
          edge <= max(nearby * 2, 1000))
    check("LIM 0 remains audible after bypass", any(Lmove[move_at:move_at + 1024]))

    Lz, _ = do_render(hit, MIX=127, GN1=0, GN2=0, GN3=0, GN4=0, DECY=127)
    ez = sum(abs(x) for x in Lz[65:65 + 4000])
    check(f"GN all 0 silent ({ez})", ez < 1000)

    Lhi, _ = do_render(hit, MIX=127, GN1=127, GN2=127, GN3=127, GN4=127, SCAL=8, DECY=127)
    Lmid, _ = do_render(hit, MIX=127, GN1=64, GN2=64, GN3=64, GN4=64, SCAL=8, DECY=127)
    e_hi = sum(abs(x) for x in Lhi[65:65 + 512])
    e_mid = sum(abs(x) for x in Lmid[65:65 + 512])
    check(f"GN127 hotter than GN64 ({e_hi} > {e_mid})", e_hi > e_mid * 1.2)

    Ltn, _ = do_render(hit, MIX=127, GN1=64, GN2=64, GN3=64, GN4=64, SCAL=127, DECY=127)
    Ltame, _ = do_render(hit, MIX=127, GN1=64, GN2=64, GN3=64, GN4=64, SCAL=8, DECY=127)
    e_tn = sum(abs(x) for x in Ltn[65:65 + 512])
    e_tame = sum(abs(x) for x in Ltame[65:65 + 512])
    check(f"SCAL127 hotter than SCAL8 ({e_tn} > {e_tame})", e_tn > e_tame * 4)

    hit_fx2 = [0] * 64 + [int(0.5 * (1 << 23))] + [0] * (8192 - 65)
    Lh2, _ = do_render(hit_fx2, fx2=True, MIX=127, PIT1=50, PIT2=64, PIT3=80, PIT4=96, DECY=127)
    early2 = sum(abs(x) for x in Lh2[65:65 + 512])
    check(f"FX2 post-hit energy ({early2})", early2 > 100_000)

    def _rail_frac(L, R):
        n = len(L) + len(R)
        if not n:
            return 0.0
        hit = sum(1 for x in L if abs(x) >= RAIL) + sum(1 for x in R if abs(x) >= RAIL)
        return hit / n

    lim0_probe = tone(220, N, amp=0.10)
    for gains in ((0, 0, 0, 0), (64, 0, 0, 0)):
        Llim0, Rlim0 = do_render(
            lim0_probe, MIX=127, SCAL=8, LIM=0, DECY=64,
            GN1=gains[0], GN2=gains[1], GN3=gains[2], GN4=gains[3],
            PIT1=24, PIT2=48, PIT3=72, PIT4=96)
        frac_lim0 = _rail_frac(Llim0, Rlim0)
        check(f"LIM 0 SCAL 8 GN {gains}: rail fraction {frac_lim0:.1%} < 0.1%",
              frac_lim0 < 0.001)

    N_LONG = int(3.0 * FS)
    N_LONG -= N_LONG % FRAMES
    drive = tone(220, N_LONG, amp=0.25)
    Ltame, Rtame = do_render(
        drive, MIX=127, SCAL=8, LIM=0, DECY=127,
        GN1=127, GN2=127, GN3=127, GN4=127,
        PIT1=0, PIT2=0, PIT3=127, PIT4=127)
    frac_tame = _rail_frac(Ltame, Rtame)
    check(f"SCAL8 max-knob rail frac {frac_tame:.1%} < 5%", frac_tame < 0.05)

    Lmax, Rmax = do_render(
        drive, MIX=127, SCAL=127, LIM=127, DECY=127,
        GN1=127, GN2=127, GN3=127, GN4=127,
        PIT1=0, PIT2=0, PIT3=127, PIT4=127)
    half = len(Lmax) // 2
    e0 = sum(abs(x) for x in Lmax[:half]) / half
    e1 = sum(abs(x) for x in Lmax[half:]) / half
    check(f"max-knob no runaway (late/early={e1 / e0 if e0 else 0:.2f} < 4)",
          e0 > 0 and e1 < e0 * 4)
    p127 = max(max(abs(x) for x in Lmax), max(abs(x) for x in Rmax))
    frac127 = _rail_frac(Lmax, Rmax)
    check(f"SCAL127+LIM127 peak under ceiling ({p127} <= {int(0.11 * RAIL)})",
          p127 <= int(0.11 * RAIL))
    check(f"SCAL127+LIM127 rail frac {frac127:.1%} < 5%", frac127 < 0.05)

    pair = do_render(
        tone(330, N, amp=0.2), inst=2,
        MIX=127, SCAL=8, DECY=127,
        GN1=127, GN2=127, GN3=127, GN4=127,
        PIT1=20, PIT2=60, PIT3=100, PIT4=120)
    for i, (Li, Ri) in enumerate(pair):
        e = sum(abs(x) for x in Li[512:])
        check(f"two-instance[{i}] has energy ({e})", e > 10_000)

    from peak_limiter_gate import verify as verify_limiter
    verify_limiter(do_render, check, FRAMES, RAIL, min_ceiling=0.10)

    from identity import compare
    same, what = compare()
    check(f"sample for sample the published 0.1.0 engine: {what}", same)

    if fails:
        sys.exit(f"{len(fails)} FAIL: {fails}")
    print("verify_ringbank: all PASS, ring gate green")


if __name__ == "__main__":
    main()