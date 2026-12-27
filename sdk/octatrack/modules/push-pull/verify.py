#!/usr/bin/env python3
"""PUSH PULL's render gate: the assembled module, run in dsp_host.

    python3 verify.py            (from anywhere; needs a built vendor tree)

No firmware is read. push-pull.asm is assembled with dsp_asm at P:0x2000, its
P table (tables.py) placed at P:0x3000, and run from a synthetic memory image,
as COMBO's gate does. Knobs arrive as value<<16. What this cannot see: the
composed image, the real dispatcher, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written: every product is the signed
     mpy/mac x0,y1 form, there is no rep, the state stays inside
     X:(r7+$00..$5b), and the constants and table offsets are tables.py's.
  2. Bit for bit the model in reference.py: noise at the defaults, the
     dearest setting, every CPS and KPS, knob automation, a trig split,
     an LFO's fraction bits, garbage before init, stored values past the
     top, two instances, TUBE and DELTA.
  3. Silence in is exact silence out at any setting, and a burst's tail
     ends in exact silence.
  4. The render matches the float design (reference.float_response) within
     0.3 dB at tones across the band; LBA and HBA at 0 are flat within 0.1 dB.
  5. What a player hears change, as numbers and not from the model: no knob
     jump steps the output (TUBE off and on under a bass included), TUBE set
     again over silence is silent, TUBE's harmonics sit at their levels, and
     LBA, HBA and the shelf cut reach the gains the README names.
  6. The cycle meter, printed for TESTING.md and evidence/performance.json.
"""
import math
import os
import pathlib
import random
import re
import struct
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402
import tables as T  # noqa: E402

Q = R.Q
ORG = 0x2000
TABLE_AT = 0x3000
failures = []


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
    sys.exit(f"[FAIL] {sub} not found: npm run upstream:tools, then make setup in that octabam checkout, "
             f"or set {name.upper()}")


DSP_ASM = _tool("dsp_asm", "dsp_host/dsp_asm")
DSP_HOST = _tool("dsp_host", "dsp_host/dsp_host")
DISASM = _tool("dsp_disasm", "disassemble/dsp56kDisassemble")


def gate(name, ok, detail=""):
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}".rstrip(), flush=True)
    if not ok:
        failures.append(name)


# A trig moves a block's split and dsp_host's -split cannot: this calls init and proc itself, as the dispatcher does,
# with the split SPLIT_A until block SPLIT_AT and SPLIT_B from it on.
MOVING = """
mv_init:
        clr     a
        move    #>$7f0,r1
        move    a,x:(r1)
        bsr     init
        rts
mv_proc:
        move    #>$7f0,r1
        move    x:(r1),a
        add     #>1,a
        move    a,x:(r1)+
        move    #>SPLIT_AT,x0
        cmp     x0,a
        move    #>SPLIT_A,b
        move    #>SPLIT_B,x0
        tgt     x0,b
        move    b,x:(r1)
        move    b,n7
        clr     a
        bsr     proc
        move    #>16,a
        move    #>$7f1,r1
        move    x:(r1),x0
        sub     x0,a
        move    a,n7
        move    #>$010000,a
        bsr     proc
        rts
"""


def assemble(work, wrap=""):
    asm, blob, sym = work / "m.asm", work / "m.bin", work / "m.sym"
    asm.write_text((HERE / "push-pull.asm").read_text().replace("$fab1e0", f"${TABLE_AT:x}").replace("\ninit:\n", wrap + "\ninit:\n", 1))
    r = subprocess.run([str(DSP_ASM), "-in", str(asm), "-org", f"{ORG:x}", "-out", str(blob), "-sym", str(sym)],
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    return blob, syms


def disassemble(blob):
    r = subprocess.run([str(DISASM), "-in", str(blob), "-pc", f"{ORG:x}", "-le"], capture_output=True, text=True)
    return [l for l in r.stdout.splitlines() if re.match(r"^[0-9a-f]{6}:", l)]


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def write_mem(blob, path):
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    body = rec(0, ORG, words) + rec(0, TABLE_AT, list(T.TABLE)) + rec(0, 0x40, [0, 0, 0, 0])
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256}
    # the allocator's table: FX1 and FX2 bases alternate, as on the unit (dsp_host's -alloc indexes it)
    x.update({0x255 + i: b for i, b in enumerate((0x1000, 0x4000, 0x1c00, 0x8000, 0x2800, 0x4000, 0x3400, 0x8000))})
    for a, v in x.items():
        body += rec(1, a, [v])
    path.write_bytes(body + struct.pack("<BII", 0xff, 0, 0))
    return len(words)


def knob_row(k):
    return R.full_row(k)


def full(rows):
    """block -> partial knob dict, as the model takes it, to block -> full dict for dsp_host."""
    cur, out = dict(R.KNOB_DEFAULTS), {}
    for b in sorted(rows):
        cur = {**cur, **rows[b]}
        out[b] = dict(cur)
    out.setdefault(0, dict(R.KNOB_DEFAULTS))
    return out


def run(work, mem, syms, insts, extra=(), tag="r"):
    """insts: [(left, right, {block: {knob: value}})]; returns [(L, R)], meter."""
    cmd = [str(DSP_HOST), "-mem", str(mem), "-init", f"{syms['init']:x}", "-proc", f"{syms['proc']:x}",
           "-ctx", "40,41,42", "-frames", "16", "-inst", str(len(insts)), "-stereo"]
    ins, n = [], max(len(i[0]) for i in insts)
    for k, (left, right, rows) in enumerate(insts):
        rows = full(rows)
        p = work / f"{tag}{k}.in"
        p.write_bytes(struct.pack(f"<{2 * len(left)}i", *[s for pair in zip(left, right) for s in pair]))
        ins.append(str(p))
        pf = work / f"{tag}{k}.params"
        pf.write_text("".join(f"{b},{','.join(map(str, knob_row(v)))}\n" for b, v in sorted(rows.items())))
        cmd += ["-params", ",".join(map(str, knob_row(rows[0]))), "-paramfile", str(pf)]
    out = work / f"{tag}.out"
    cmd += ["-blocks", str((n + 15) // 16), "-in", ",".join(ins), "-out", str(out), *extra]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_host exit {r.returncode}:\n{r.stdout[-2000:]}{r.stderr}")
    res = []
    for k in range(len(insts)):
        data = (out if k == 0 else pathlib.Path(f"{out}.i{k}")).read_bytes()
        o = list(struct.unpack(f"<{len(data) // 4}i", data))
        res.append((o[0::2], o[1::2]))
    meter = re.search(r"\(([\d.]+)/sample max", r.stdout)
    return res, (float(meter.group(1)) if meter else None), r.stdout


def s24(v):
    return [((s & 0xffffff) ^ 0x800000) - 0x800000 for s in v]


def noise(n, amp, seed):
    rnd = random.Random(seed)
    return [round(amp * Q * (rnd.random() * 2 - 1)) for _ in range(n)]


def tone(f, amp, n):
    return [round(amp * Q * math.sin(2 * math.pi * f * i / R.FS)) for i in range(n)]


def same(name, got, left, right, rows, **kw):
    want_l, want_r, _ = R.render(left, right, rows, **kw)
    gl, gr = s24(got[0][:len(left)]), s24(got[1][:len(right)])
    bad = next((i for i in range(len(left)) if (gl[i], gr[i]) != (want_l[i], want_r[i])), None)
    gate(name, bad is None, "" if bad is None else
         f"first difference at frame {bad}: {gl[bad]},{gr[bad]} vs model {want_l[bad]},{want_r[bad]}")


def rms(v):
    return math.sqrt(sum(s * s for s in v) / len(v)) or 1e-30


# dB, written down from the accepted 0.1.0 design: LBA's boost and dip, HBA's peak and shelf cut
WANT = (11.5, -5.2, 11.8, -1.1)
DEAR = {"CPS": 4, "LBA": 127, "KPS": 6, "HQ": 0, "HBA": 127, "TUBE": 127, "OUT": 127, "DELTA": 1}


class Checks:
    """The two-seed state check under the name module:doctor looks for."""

    def __init__(self, work, mem, syms):
        self.args = (work, mem, syms)

    def two_seeds(self, name, insts):
        """The same output with the state filled from two seeds before init: nothing is read before it is written."""
        outs = [run(*self.args, insts, extra=("-dirty", seed), tag="seed")[0] for seed in ("0x5a5a5a", "0xa3c5e7")]
        gate(name, outs[0] == outs[1])


def level_db(got, f, n):
    """A tone's level in the second half of a render, by a least-squares sine fit, in dB re full scale."""
    v = s24(got)[n // 2:n]
    w = 2 * math.pi * f / R.FS
    cs = [math.cos(w * (i + n // 2)) for i in range(len(v))]
    sn = [math.sin(w * (i + n // 2)) for i in range(len(v))]
    scc, sss, scs = sum(c * c for c in cs), sum(s * s for s in sn), sum(c * s for c, s in zip(cs, sn))
    yc, ys = sum(y * c for y, c in zip(v, cs)), sum(y * s for y, s in zip(v, sn))
    det = scc * sss - scs * scs
    ac, as_ = (yc * sss - ys * scs) / det, (ys * scc - yc * scs) / det
    return 20 * math.log10(math.hypot(ac, as_) / Q + 1e-30)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        work = pathlib.Path(tmp)
        blob, syms = assemble(work)
        mem = work / "m.mem"
        nwords = write_mem(blob, mem)
        print(f"[INFO] assembled {nwords} words, table {len(T.TABLE)}")

        # 1. decodes as written
        src = (HERE / "push-pull.asm").read_text()
        body = [l.split(";")[0].strip() for l in src.splitlines()]
        dis = disassemble(blob)
        products = [l for l in dis if re.search(r"\b(mpy|mac)", l)]
        signed = all(re.search(r"\b(mpy|mac)\s+x0,y1,[ab]\b", l) for l in products)
        wanted = sum(1 for l in body if re.match(r"(mpy|mac)\s", l))
        gate("1 products are signed mpy/mac x0,y1", signed and len(products) == wanted,
             f"({len(products)} in the disassembly, {wanted} in the source)")
        gate("1 no rep, no mpysu/macsu", not any(re.search(r"\brep\b|mpysu|macsu", l) for l in dis))
        offsets = [int(m, 16) for m in re.findall(r"\(r[57]\+\$([0-9a-f]+)\)", src)]
        gate("1 state inside X:(r7+$00..$5b), the block init clears", max(offsets) <= 0x5b and "do      #92," in src,
             "(highest $%02x)" % max(offsets))
        luas = [int(m, 16) for m in re.findall(r"lua\s+\(r\d\+\$([0-9a-f]+)\)", src)]
        gate("1 every lua displacement fits its 7-bit field (a larger one wraps below r7)",
             max(luas) <= 0x3f, "(largest $%02x)" % max(luas))
        imms = {int(m, 16) for m in re.findall(r"#>\$([0-9a-f]{6})", src)}
        missing = [k for k, v in T.CONST.items() if (v & 0xffffff) not in imms]
        gate("1 the assembly carries tables.py's constants", not missing, f"missing {missing}" if missing else "")
        offs = [k for k, v in T.OFFSETS.items() if v and f"move    #>{v},x0" not in src]
        gate("1 the assembly finds every table where tables.py puts it", not offs, f"missing {offs}" if offs else "")

        # 2. bit for bit the model
        n = 16 * 160
        nl, nr = noise(n, 0.5, 1), noise(n, 0.5, 2)
        t = tone(220, 0.9, n)
        hot = tone(3000, 0.5, n)
        (got,), meter_def, _ = run(work, mem, syms, [(nl, nr, {})], tag="def")
        same("2 defaults, stereo noise", got, nl, nr, {})
        (got,), meter_hot, _ = run(work, mem, syms, [(t, nl, {0: DEAR})], tag="hot")
        same("2 dearest setting, a loud tone and noise", got, t, nl, {0: DEAR})
        for c in range(5):
            k = {"CPS": c, "LBA": 100, "HBA": 60}
            (got,), _, _ = run(work, mem, syms, [(t, nl, {0: k})], tag="cps")
            same(f"2 CPS {T.CPS_NAMES[c]}", got, t, nl, {0: k})
        for c in range(len(T.KPS_NAMES)):
            k = {"KPS": c, "HBA": 127, "HQ": 30 * (c % 5), "LBA": 40}
            (got,), _, _ = run(work, mem, syms, [(nl, hot, {0: k})], tag="kps")
            same(f"2 KPS {T.KPS_NAMES[c]}", got, nl, hot, {0: k})
        rows = {0: {}, 10: {"LBA": 127, "HBA": 0}, 20: {"LBA": 0, "HBA": 127, "HQ": 0}, 30: {"HQ": 127, "OUT": 127},
                40: {"LBA": 64, "HBA": 64, "HQ": 64, "CPS": 0}, 60: {"KPS": 0, "OUT": 0}, 61: {"OUT": 90, "LBA": 13},
                62: {"KPS": 6, "CPS": 4, "HBA": 1}, 70: {"TUBE": 1}, 80: {"TUBE": 127, "OUT": 40},
                90: {"TUBE": 0, "DELTA": 1}, 100: {"DELTA": 0, "TUBE": 64}, 120: dict(R.KNOB_DEFAULTS)}
        (got,), _, _ = run(work, mem, syms, [(nl, nr, rows)], tag="auto")
        same("2 knob automation", got, nl, nr, rows)
        (got,), _, _ = run(work, mem, syms, [(nl, nr, rows)], extra=("-split", "5"), tag="split")
        same("2 a trig split every block", got, nl, nr, rows, split=5)
        for at in (1, 8, 9, 15):
            (got,), _, _ = run(work, mem, syms, [(nl, nr, rows)], extra=("-split", str(at)), tag="split")
            same(f"2 a trig split at frame {at}", got, nl, nr, rows, split=at)
        (got,), _, _ = run(work, mem, syms, [(nl, nr, {0: {"LBA": 30, "HBA": 70}})],
                           extra=("-pword", "0:2=1eb700", "-pword", "0:5=46c300"), tag="lfo")
        same("2 LBA and HBA with an LFO's fraction bits", got, nl, nr, {0: {"LBA": 30, "HBA": 70}},
             pwords={2: 0xb700, 5: 0xc300})
        (got,), _, _ = run(work, mem, syms, [(nl, nr, rows)], extra=("-dirty", "0x5a5a5a"), tag="dirty")
        same("2 garbage state before init", got, nl, nr, rows)
        Checks(work, mem, syms).two_seeds("2 the same output from state filled with two seeds",
                                          [(nl, nr, rows), (t, nl, {0: DEAR})])
        k = {"CPS": 9, "KPS": 12, "DELTA": 5}
        (got,), _, _ = run(work, mem, syms, [(nl, nr, {0: k})], tag="over")
        same("2 stored CPS, KPS and DELTA past the top", got, nl, nr, {0: k})
        a, b = run(work, mem, syms, [(nl, nr, {}), (t, t, {0: {"LBA": 110, "KPS": 5, "HBA": 90, "TUBE": 80}})],
                   tag="two")[0]
        same("2 two instances: the first", a, nl, nr, {})
        same("2 two instances: the second", b, t, t, {0: {"LBA": 110, "KPS": 5, "HBA": 90, "TUBE": 80}})
        for tb in (1, 16, 50, 100, 127):
            k = {"TUBE": tb, "LBA": 90, "HBA": 50}
            (got,), _, _ = run(work, mem, syms, [(t, nl, {0: k})], tag="tube")
            same(f"2 TUBE {tb}, a loud tone", got, t, nl, {0: k})
        (got,), _, _ = run(work, mem, syms, [(nl, nr, {0: {"LBA": 0, "HBA": 0, "DELTA": 1}})], tag="delta")
        same("2 DELTA with nothing set", got, nl, nr, {0: {"LBA": 0, "HBA": 0, "DELTA": 1}})

        # 3. silence
        z = [0] * n
        for k in ({}, DEAR, {"OUT": 0}, {"LBA": 127, "CPS": 0}, {"HBA": 127, "HQ": 127, "KPS": 0},
                  *({"TUBE": v, "LBA": 127, "HBA": 127} for v in (1, 33, 64, 127))):
            (got,), _, _ = run(work, mem, syms, [(z, z, {0: k})], tag="zero")
            gate(f"3 silence in, silence out at {k or 'the defaults'}", not any(s24(got[0]) + s24(got[1])))
        m3 = 44100 * 3
        burst = noise(4410, 0.5, 3) + [0] * (m3 - 4410)
        for k in ({**DEAR, "DELTA": 0}, {"LBA": 127, "CPS": 0, "HBA": 127, "HQ": 0, "KPS": 6}, {"TUBE": 64, "LBA": 60}):
            (got,), _, _ = run(work, mem, syms, [(burst, burst, {0: k})], tag="tail")
            gate(f"3 a burst's tail at {k} ends in exact silence",
                 not any(s24(got[0][-44100:]) + s24(got[1][-44100:])))

        # 4. the float design
        m = 16 * 400
        worst = 0.0
        for k in ({"LBA": 127, "CPS": 2}, {"LBA": 70, "CPS": 0}, {"LBA": 127, "CPS": 4},
                  {"HBA": 127, "KPS": 3, "HQ": 0}, {"HBA": 90, "KPS": 6, "HQ": 127}, {"HBA": 127, "KPS": 0, "HQ": 64},
                  {"LBA": 100, "HBA": 100, "KPS": 5, "HQ": 40}):
            kk = {**R.KNOB_DEFAULTS, **k}
            for f in (40, 100, 300, 1000, 3000, 6000, 12000):
                x = tone(f, 0.05, m)
                (got,), _, _ = run(work, mem, syms, [(x, x, {0: k})], tag="float")
                d = level_db(got[0], f, m) - (20 * math.log10(0.05) + 20 * math.log10(abs(R.float_response(f, kk))))
                worst = max(worst, abs(d))
        gate("4 the render matches the float design within 0.3 dB", worst < 0.3, f"(worst {worst:.3f} dB)")
        flat = 0.0
        for f in (30, 200, 1000, 5000, 15000):
            x = tone(f, 0.25, m)
            (got,), _, _ = run(work, mem, syms, [(x, x, {})], tag="flat")
            flat = max(flat, abs(level_db(got[0], f, m) - 20 * math.log10(0.25)))
        gate("4 LBA and HBA at 0 are flat", flat < 0.1, f"(worst {flat:.3f} dB)")

        # 5. by numbers: the model repeats the assembly, so it cannot catch a design fault
        n5, at = 16 * 1200, 600
        for name, f, amp, k0, k1 in (
                ("TUBE 127 to 0", 55, 0.5, {"TUBE": 127}, {"TUBE": 0}), ("TUBE 0 to 127", 55, 0.5, {}, {"TUBE": 127}),
                ("HBA 0 to 127", 440, 0.3, {"KPS": 3}, {"HBA": 127}), ("HBA 127 to 0", 440, 0.3, {"KPS": 3, "HBA": 127}, {"HBA": 0}),
                ("HQ 0 to 127", 440, 0.3, {"KPS": 3, "HBA": 127, "HQ": 0}, {"HQ": 127}),
                ("KPS 3 to 16", 440, 0.3, {"KPS": 0, "HBA": 127}, {"KPS": 6}),
                ("LBA 0 to 127", 55, 0.1, {}, {"LBA": 127}), ("CPS 20 to 150", 55, 0.1, {"CPS": 0, "LBA": 127}, {"CPS": 4})):
            x = tone(f, amp, n5)
            (got,), _, _ = run(work, mem, syms, [(x, x, {0: k0, at: k1})], tag="step")
            v = s24(got[0])
            d = [abs(b - a) for a, b in zip(v, v[1:])]
            here, usual = max(d[at * 16 - 8:at * 16 + 800]), max(max(d[at * 16 - 1700:at * 16 - 100]), max(d[-1700:]))
            gate(f"5 {name} at once does not click", here < 1.2 * usual, f"({here / usual:.2f} x the tone's own largest step)")
        x = tone(55, 0.9, 16 * 590) + [0] * (16 * 910)
        (got,), _, _ = run(work, mem, syms, [(x, x, {0: {"TUBE": 127}, 580: {"TUBE": 0}, 1300: {"TUBE": 127}})], tag="thump")
        gate("5 TUBE set again over silence is silent", not any(s24(got[0])[16 * 1300:]))
        x = tone(100, 0.98, m)
        (got,), _, _ = run(work, mem, syms, [(x, x, {0: {"TUBE": 127, "OUT": 45}})], tag="harm")
        h1, h2, h3 = (level_db(got[0], 100 * h, m) for h in (1, 2, 3))
        gate("5 TUBE 127 on a full-scale bass: 2nd harmonic at -10.5 dB, the 3rd at -30",
             abs(h2 - h1 + 10.5) < 1 and abs(h3 - h1 + 30) < 2, f"({h2 - h1:.1f}, {h3 - h1:.1f} dB)")

        def gain(f, k):
            x = tone(f, 0.02, m)
            (got,), _, _ = run(work, mem, syms, [(x, x, {0: k})], tag="gain")
            return level_db(got[0], f, m) - 20 * math.log10(0.02)
        for name, f, k, want in (("LBA 127 at CPS 60, 60 Hz", 60, {"LBA": 127}, WANT[0]),
                                 ("LBA 127's dip, 500 Hz", 500, {"LBA": 127}, WANT[1]),
                                 ("HBA 127 at KPS 5, HQ 64, 5 kHz", 5000, {"HBA": 127, "KPS": 2}, WANT[2]),
                                 ("HBA 127's shelf cut at KPS 3, 16 kHz", 16000, {"HBA": 127, "KPS": 0}, WANT[3])):
            g = gain(f, k)
            gate(f"5 {name}: {want:+.1f} dB", abs(g - want) < 0.5, f"({g:+.2f})")

        # 6. cost
        worst_split = max(run(work, mem, syms, [(nl, nr, {0: DEAR})], extra=("-split", str(at)), tag="cost")[1]
                          for at in range(1, 16))
        gate("6 the dearest setting with any trig split stays inside the base's budget for one slot (414)",
             worst_split <= 414, f"({worst_split})")
        # 7. a trig that moves the split: the knobs once a block, for every pair of an old and a new split
        def setups(p, q):
            mdl, out = R.Model(), []
            words = R.knob_words(R.KNOB_DEFAULTS)
            for blk in range(8):
                sp, c = (p if blk < 4 else q), 0
                for n_, main_ in ((sp, False), (16 - sp, True)) if sp else ((16, True),):
                    mdl.call([(0, 0)] * n_, words, main_)
                    c += mdl.worked
                out.append(c)
            return out
        odd = [(p, q) for p in range(16) for q in range(16)
               if max(setups(p, q)) > 1 or min(setups(p, q)[2:]) < 1]
        gate("7 the knobs are worked out once a block for all 256 pairs of an old and a new trig split", not odd, f"{odd[:6]}" if odd else "")
        at, nm = 100, 16 * 200
        ml, mr = nl[:nm], nr[:nm]
        rows = {0: DEAR, at: {"KPS": 0, "TUBE": 20}, at + 3: {"LBA": 10, "CPS": 1}}
        costs = []
        for p, q in ((11, 5), (15, 1), (9, 7), (5, 11), (1, 15), (5, 5)):
            wrap = MOVING.replace("SPLIT_AT", str(at)).replace("SPLIT_A", str(p)).replace("SPLIT_B", str(q))
            sub = work / f"mv{p}-{q}"
            sub.mkdir()
            b2, s2 = assemble(sub, wrap)
            m2 = sub / "m.mem"
            write_mem(b2, m2)
            s2 = dict(s2, init=s2["mv_init"], proc=s2["mv_proc"])
            (got,), cost, _ = run(sub, m2, s2, [(ml, mr, rows)], tag="mv")
            same(f"7 split {p} then {q}, knobs jump with the trig", got, ml, mr, rows, split=lambda blk: p if blk < at else q)
            costs.append(run(sub, m2, s2, [(ml, mr, {0: DEAR})], tag="mvc")[1])
        gate("7 a moving split costs no more than a steady one", max(costs) - costs[-1] < 1, f"({costs}, the last one steady)")
        print(f"[INFO] cycle meter: {meter_def} a sample at the defaults, {meter_hot} at the dearest setting")
    if failures:
        sys.exit(f"[FAIL] {len(failures)}: {', '.join(failures)}")
    print("[PASS] push-pull")


if __name__ == "__main__":
    main()
