#!/usr/bin/env python3
"""TAPEHEAD's render gate: the assembled module, run, against the float JSFX.

    python3 verify.py            (from anywhere; needs a built vendor tree)

No firmware is read. The module is assembled with dsp_asm and run by
dsp_host as ONE instance from a synthetic memory image: the module at
P:0x2000, a no-op frame-context routine (-ctx 40,41,42), the control words
the stock setup would leave (16-sample blocks, r7 = 0x6200, r6 = 0x506).
Page-1 knobs arrive as value<<16, exactly as dsp_host and the dispatcher
hand them over. What this cannot see: the composed image, placement next to
other modules, the real dispatcher and the panel. Those belong to `make
check` once the module is out of sdk/drafts, and to hardware.

Gates, each of which has failed on a real defect or would fail on a
plausible one:
  1. The sample loop is straight-line (no control transfer in its body) and
     proc calls nothing.
  2. No instruction decodes as mpysu: an mpy operand order dsp_asm does not
     know becomes mpysu, which silently corrupts a negative second operand
     (and the Octamod build refuses an unaudited one).
  3. Zero in -> exactly zero out, every COLOR, maximum DRIVE.
  4. Peak error against reference.py <= 1e-3, in the JSFX's units (the
     module's error x INPUT_GAIN), over COLOR x DRIVE {0,36,127} x TRIM
     {0,18,127} x impulse, step, 220 Hz .. 12 kHz, each at -2 dBFS (the
     input clip engaged) and at 0.22 FS (a normalized sample at the default
     AMP VOL 64). The unfixed octabam code measured 1.6 here.
  7. The level fix: at the unit's working level, DRIVE 36 has the JSFX's
     THD on a normalized 100 Hz sine within 1 dB (it was 22 dB short).
  5. COLOR = 1 renders MEDIUM, not BRIGHT (the decode of a value<<16 word).
  6. L and R are independent: a stereo render equals two mono renders,
     bit for bit.
  8. Bit-identical to 0.1.2's arithmetic (Shipped below, an integer model of
     that code): sixteen copies at once, eight a core, split 0..15, each with
     its own signal, knob moves and junk in its r7 block. 0.1.2's own code
     passes this gate too.
"""
import math
import os
import pathlib
import random
import re
import shutil
import struct
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference  # noqa: E402

Q = 1 << 23
ORG = 0x2000
TOL = 1e-3


def _tool(name, sub):
    env = os.environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    for base in [HERE, *HERE.parents]:
        for root in (base, base / "sdk" / "octabam"):
            p = root / "vendor/dsp56300/build/source" / sub
            if p.exists():
                return p
    sys.exit(f"[FAIL] {sub} not found: build the vendor tree (sdk/octabam: "
             f"scripts/vendor.sh dsp56300, then cmake) or set {name.upper()}")


DSP_ASM = _tool("dsp_asm", "dsp_host/dsp_asm")
DSP_HOST = _tool("dsp_host", "dsp_host/dsp_host")
DISASM = _tool("dsp_disasm", "disassemble/dsp56kDisassemble")

failures = []


def gate(name, ok, detail=""):
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}".rstrip(), flush=True)
    if not ok:
        failures.append(name)


def assemble(work, org=ORG):
    blob, sym = work / f"tapehead{org:x}.bin", work / f"tapehead{org:x}.sym"
    r = subprocess.run([str(DSP_ASM), "-in", str(HERE / "tapehead.asm"), "-org", f"{org:x}",
                        "-out", str(blob), "-sym", str(sym)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {}
    for line in sym.read_text().splitlines():
        if line.strip():
            k, v = line.split()
            syms[k] = int(v, 16)
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    return blob, words, syms


def disassemble(blob):
    r = subprocess.run([str(DISASM), "-in", str(blob), "-pc", f"{ORG:x}", "-le"],
                       capture_output=True, text=True)
    out = []
    for line in r.stdout.splitlines():
        m = re.match(r"^([0-9a-f]{6}):\s+(\S+)\s*([^;]*)", line)
        if m:
            out.append((int(m.group(1), 16), m.group(2), m.group(3).strip()))
    return out


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def write_mem(words, path, org=ORG, junk=b""):
    body = rec(0, org, words) + rec(0, 0x40, [0, 0, 0, 0]) + junk
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    path.write_bytes(body + struct.pack("<BII", 0xff, 0, 0))


def run(work, mem, syms, knobs, samples, stereo=False, tag="r"):
    inp, out = work / f"{tag}.in", work / f"{tag}.out"
    inp.write_bytes(struct.pack(f"<{len(samples)}i", *samples))
    frames = len(samples) // (2 if stereo else 1)
    cmd = [str(DSP_HOST), "-mem", str(mem), "-init", f"{syms['init']:x}",
           "-proc", f"{syms['proc']:x}", "-ctx", "40,41,42", "-frames", "16",
           "-blocks", str((frames + 15) // 16),
           "-params", ",".join(map(str, list(knobs) + [0] * (8 - len(knobs)))),
           "-in", str(inp), "-out", str(out)] + (["-stereo"] if stereo else [])
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_host exit {r.returncode}:\n{r.stdout[-2000:]}{r.stderr}")
    data = out.read_bytes()
    o = list(struct.unpack(f"<{len(data) // 4}i", data))
    meter = re.search(r"\(([\d.]+)/sample max", r.stdout)
    return o, float(meter.group(1)) if meter else None


# ---- 0.1.2's arithmetic, instruction for instruction, on the 56-bit accumulator ----
def acc(w):
    return w << 24


def lim(a):
    """A move from an accumulator: the upper 24 bits, limited."""
    return max(-Q, min(Q - 1, a >> 24))


def mul(x, y):
    return 2 * x * y


def between(p, lo, hi):
    """Its branchless max, then min: (A + B +/- |A - B|) / 2, B a 24-bit copy of A."""
    m = (abs(p - acc(lo)) + acc(lim(p)) + acc(lo)) >> 1
    return (acc(lim(m)) + acc(hi) - abs(m - acc(hi))) >> 1


class Shipped:
    COLOR = ((0x2627A2, 0x356AB0), (0x425882, 0x5CE250), (0x5944C4, 0x7CF9E0))
    DRIVE = (0x066576, 0x0EE664, 0x0F580E, 0x1342CD, 0xFCB5F2 - 2 * Q, 0x0B61C8)
    TRIM = (0x1665E5, 0xC9EFD6 - 2 * Q, 0x407484, 0xCFA940 - 2 * Q, 0x167522, 0xFB15DA - 2 * Q)

    def __init__(self):
        self.y = [[0, 0], [0, 0]]

    @staticmethod
    def poly(c, raw):
        t = p = raw << 16
        a = acc(c[0])
        for k in c[1:]:
            a += mul(p, k)
            p = lim(mul(t, p))
        return a

    def knobs(self, drive, trim, color):
        self.k2, self.k3 = self.COLOR[color]
        self.drive, self.trim = lim(self.poly(self.DRIVE, drive)), lim(self.poly(self.TRIM, trim) << 2)

    def smoothstep(self, y):
        v = lim(acc(lim(between(mul(y, self.drive), -0x20000, 0x01FFFF))) << 6)
        m = lim(abs(acc(v)))
        cube = mul(v, lim(mul(m, m)))
        return lim((acc(v) >> 1) + acc(v) - (acc(lim(cube)) >> 1))

    def sample(self, ch, x):
        y = self.y[ch]
        xs = lim(acc(lim(acc(x) << 2)) >> 2)
        y1 = lim(acc(y[0]) + mul(y[1], self.k2))
        y3 = lim(acc(y[1]) + mul(y1, 0x5B6DB6) - acc(xs))
        y2 = lim(acc(y[1]) - mul(y3, self.k3))
        self.y[ch] = [y1, y2]
        g = lim(mul(lim(acc(lim(between(acc(y3), -0x200000, 0x1FFFFF))) << 2), 0x4A23CF))
        a = acc(self.smoothstep(y1)) + acc(self.smoothstep(y2)) - (acc(g) << 1)
        return lim(acc(lim(mul(lim(a >> 2), self.trim) << 2)) >> 2)


def sixteen_copies(work, blocks=250):
    """Eight copies on each core in one run; copy k has split k, its own signal, knob moves and r7 junk."""
    R, n = random.Random(26), 16 * blocks
    mems, syms = [], []
    for core, org in enumerate((ORG, 0x2345)):
        _, words, sy = assemble(work, org)
        junk = b"".join(rec(1, 0x6100 + 0x100 * i, [R.randrange(1 << 24) for _ in range(0x84)]) for i in range(8))
        mems.append(work / f"core{core}.mem")
        write_mem(words, mems[core], org, junk)
        syms.append(sy)
    cmd = [str(DSP_HOST), "-mem", str(mems[0]), "-memB", str(mems[1]), "-ctx", "40,41,42", "-ctxB", "40,41,42",
           "-inst", "16", "-stereo", "-frames", "16", "-blocks", str(blocks), "-core", ",".join(["0"] * 8 + ["1"] * 8),
           "-r7", ",".join(str(1 + k % 8) for k in range(16)), "-alloc", ",".join(str(1 + k % 8) for k in range(16)),
           "-audioidx", ",".join("01234578"[k % 8] for k in range(16)),   # 6 would sit on the control words
           "-init", ",".join(f"{syms[k // 8]['init']:x}" for k in range(16)),
           "-proc", ",".join(f"{syms[k // 8]['proc']:x}" for k in range(16)),
           "-split", ",".join(str(k) for k in range(16)), "-out", str(work / "copies")]
    inputs, want = [], []
    for k in range(16):
        draw = (lambda: R.randrange(-Q, Q), lambda: R.choice((-Q, Q - 1)), lambda: R.randrange(-Q // 4, Q // 4),
                lambda: R.randrange(-300, 300))[k % 4]
        x = [draw() for _ in range(2 * n)]
        if k % 5 == 4:
            x[: n // 2] = [0] * (n // 2)                       # silence, then the signal
        model, kn, rows, out = Shipped(), [127, 127, k % 3], [], []
        for b in range(blocks):
            if b and b % (1, 1, 7, 40)[k // 4] == 0:           # every block .. every 40th
                kn = [R.choice((0, 127, R.randrange(128), kn[0])), R.choice((0, 127, R.randrange(128), kn[1])),
                      R.randrange(3)]
            rows.append(f"{b}," + ",".join(map(str, kn + [0] * 9)))
            model.knobs(*kn)
            out += [model.sample(i & 1, x[i]) for i in range(32 * b, 32 * b + 32)]
        want.append(out)
        inputs.append(str(work / f"copies.in{k}"))
        pathlib.Path(inputs[k]).write_bytes(struct.pack(f"<{2 * n}i", *x))
        (work / f"copies.p{k}").write_text("\n".join(rows) + "\n")
        cmd += ["-params", rows[0].split(",", 1)[1], "-paramfile", str(work / f"copies.p{k}")]
    r = subprocess.run(cmd + ["-in", ",".join(inputs)], capture_output=True, text=True, timeout=600)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_host exit {r.returncode}:\n{r.stdout[-2000:]}{r.stderr}")
    bad = []
    for k in range(16):
        got = (work / ("copies" if k == 0 else f"copies.i{k}")).read_bytes()
        if not any(got) or list(struct.unpack(f"<{len(got) // 4}i", got)) != want[k]:
            bad.append(k)
    gate(f"bit-identical to 0.1.2: 16 copies, {n} frames each, splits 0..15, moving knobs, both cores", not bad,
         f"copies {bad} differ" if bad else "")


def signal(kind, n=4800, amp=None):
    if kind == "impulse":
        return [round((amp or 0.9) * Q) if i == 0 else 0 for i in range(n)]
    if kind == "step":
        return [round((amp or 0.5) * Q)] * n
    return [round((amp or 0.8) * (Q - 1) * math.sin(2 * math.pi * kind * i / 44100))
            for i in range(n)]


def thd_db(y, f, sr=44100):
    import numpy as np
    y = np.asarray(y[len(y) // 2:])
    Y = np.abs(np.fft.rfft(y * np.hanning(len(y))))
    def b(k):
        c = int(round(k * f * len(y) / sr))
        return Y[c - 2:c + 3].max()
    return 20 * math.log10(math.sqrt(sum(b(k) ** 2 for k in range(2, 10))) / b(1))


def main():
    work = pathlib.Path(tempfile.mkdtemp(prefix="tapehead-verify-"))
    try:
        blob, words, syms = assemble(work)
        mem = work / "tapehead.mem"
        write_mem(words, mem)
        dis = disassemble(blob)
        print(f"assembled {len(words)} words; init P:{syms['init']:04x} proc P:{syms['proc']:04x}")

        # 1. straight-line sample loop
        transfer = re.compile(r"^(b|j)(sr|ra|mp|cc|cs|ne|eq|lt|le|gt|ge|pl|mi|clr|set|sclr|sset)?$|^(b|j)s|^do|^rep|^brk|^enddo|^rts")
        proc = [d for d in dis if syms["proc"] <= d[0]]
        loops = [i for i, d in enumerate(proc) if d[1] == "do"]
        body = [d for d in proc[loops[-1] + 1:] if d[0] < syms["tpsmp"]] if loops else []
        bad = [f"{a:04x} {m}" for a, m, _ in body if transfer.match(m)]
        bad += [f"{a:04x} {m}" for a, m, _ in proc if m.startswith(("bsr", "jsr"))]
        gate("the sample loop is straight-line, proc calls nothing", len(loops) == 2 and len(body) > 30 and not bad,
             ", ".join(bad))

        # 2. mpysu census
        su = [(hex(a), ops) for a, m, ops in dis if m == "mpysu"]
        gate("no mpysu anywhere", not su, str(su))

        # 3. silence
        for color in range(3):
            o, _ = run(work, mem, syms, [127, 0, color], [0] * 1600, tag="silence")
            gate(f"COLOR {color}: zero in, zero out", not any(o))

        # 4. against the JSFX
        worst, where, ipc = 0.0, None, 0.0
        for color in range(3):
            for drive in (0, 36, 127):
                for trim in (0, 18, 127):
                    for kind in ("impulse", "step", 220, 1000, 4000, 12000):
                        for amp in (None, 0.22):
                            x = signal(kind, amp=amp)
                            o, m = run(work, mem, syms, [drive, trim, color], x, tag="grid")
                            ipc = max(ipc, m or 0)
                            ref = reference.render(drive, trim, color, [v / Q for v in x])
                            e = max(abs(a / Q - b) for a, b in zip(o[0::2], ref))
                            e *= reference.INPUT_GAIN
                            if e > worst:
                                worst, where = e, (color, drive, trim, kind, amp or "hot")
        gate(f"peak error vs the float JSFX <= {TOL} (JSFX units)", worst <= TOL,
             f"worst {worst:.2e} at COLOR/DRIVE/TRIM/signal/level {where}")
        print(f"       meter: {ipc:.1f} instructions/sample (one instance, dsp_host)")

        # 5. COLOR = 1 is MEDIUM
        x = signal(1000, 1600)
        o, _ = run(work, mem, syms, [36, 18, 1], x, tag="med")
        e = {c: max(abs(a / Q - b) for a, b in
                    zip(o[0::2], reference.render(36, 18, c, [v / Q for v in x]))) for c in (1, 2)}
        gate("COLOR 1 renders MEDIUM, not BRIGHT", e[1] <= TOL and e[2] > 10 * TOL,
             f"error vs MED {e[1]:.1e}, vs BRGT {e[2]:.1e}")

        # 6. stereo independence
        left, right = signal(220, 1600), signal(4000, 1600)
        st, _ = run(work, mem, syms, [100, 18, 2],
                    [v for pair in zip(left, right) for v in pair], stereo=True, tag="st")
        ml, _ = run(work, mem, syms, [100, 18, 2], left, tag="ml")
        mr, _ = run(work, mem, syms, [100, 18, 2], right, tag="mr")
        gate("stereo render == two mono renders, bit for bit",
             st[0::2] == ml[0::2] and st[1::2] == mr[1::2])

        # 8. the arithmetic of 0.1.2, bit for bit
        sixteen_copies(work)

        # 7. the level fix: unit level vs the JSFX at DAW level
        n = 22050
        daw = [0.89 * math.sin(2 * math.pi * 100 * i / 44100) for i in range(n)]
        unit = [round(v * 0.254 * (Q - 1)) for v in daw]
        o, _ = run(work, mem, syms, [36, 18, 0], unit, tag="thd")
        t_mod = thd_db([v / Q for v in o[0::2]], 100)
        t_jsfx = thd_db(reference.render_jsfx(36, 18, 0, daw), 100)
        gate("DRIVE 36 at AMP VOL 64 saturates like the JSFX at 0 dBFS",
             abs(t_mod - t_jsfx) <= 1.0,
             f"THD module {t_mod:.1f} dB, JSFX {t_jsfx:.1f} dB")
    finally:
        shutil.rmtree(work, ignore_errors=True)

    if failures:
        sys.exit(f"[FAIL] {len(failures)} TAPEHEAD gate(s): {', '.join(failures)}")
    print("all TAPEHEAD gates passed")


if __name__ == "__main__":
    main()
