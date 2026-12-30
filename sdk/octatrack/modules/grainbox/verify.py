#!/usr/bin/env python3
"""Grainbox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--type N --var N]
    python3 -B verify.py --stamp ENGINE.asm           (prints SHIPPED: 0.1.0's engine.asm, from git)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot). Knobs arrive as value << 16; TYPE is slot 6 and VAR
slot 8 (bits 16-23 of r6+$c and r6+$d); the tempo word, tempo24 << 8, is r6+$13. What this cannot see: the
composed image, the real dispatcher and allocator, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac, no rep, no mpysu/macsu; the source names an operand pair in
     the order that assembles as signed, FORMS lists them as the disassembler prints them), no label is a
     prefix of another (case-blind), the state stays inside X:(r7+$00..$81), and proc returns with every
     modifier register it set to a modulus linear again.
  2. Bit for bit the model: every TYPE and VAR looping at every slice, the defaults at three tempos, TIME 1/4
     and 1/2 through every chunk, every
     knob swept, a tempo change while playing, a 5-frame trig split every block, a knob word carrying an LFO's
     fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (dry).
  3. Silence in is exact silence out; a burst's tail ends in exact silence; after the input stops, every type falls
     silent within 6 s at TAIL 127, and every TYPE and VAR at TIME 1/4 within 4.2 s (the silence watch).
  4. The cycle meter, printed for TESTING.md: every TYPE and VAR, the dearest setting, TAIL's ring-freeze path.
  5. Eight instances at a time, four a core, each on its own buffer: every TYPE and VAR, knobs at their ends, still and
     turning, a trig split at each of 1-15 and none, noise, a full-scale square, bursts, near silence and silence. Bit for
     bit the model, from state filled with either of two seeds (the instance dsp_host writes a word into is only
     compared between its two seeds); and bit for bit 0.1.0 (SHIPPED, its output's hashes) with
     SHAP held at 40 or less and FDBK under 127, where neither change of 0.1.1 acts.
  6. The words of the slot's buffer it writes, on both cores, from two fills: the ring, BLUR's lines and the seven rows of the passes, +0..+15830.
     The rest of its 256-word X block, above STATE_LAST, stays as it was.
  7. The dearest block, trig splits and moving knobs included, stays within DECLARED instructions a sample.
"""
import hashlib
import pathlib
import random
import re
import struct
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _library():
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base / "sdk/octatrack/tools"
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


sys.path.insert(0, str(_library()))
import dsp_gate as G  # noqa: E402
import reference as R  # noqa: E402

SOURCE = HERE / "engine.asm"
STATE_LAST = 0x81                       # the state the package declares ends here
FORMS = ("x0,y1", "y0,x0", "y1,y0", "y1,x1", "x1,y0", "x1,x0", "y0,y0")   # signed products, as the disassembler writes them
DECLARED = 300                           # executed instructions a sample, the dearest block (the package's --cycles)
BUFFER_WORDS = 15831                     # of the slot's Y buffer, from its first word
SHIPPED = """
5126de368131 ecb43ea3243f c35f2323a91c 678e86030f57 5d7db470e785 2f1f479653c5 ac554611f32c
8eafc7bd411c d0d5a4eaad23 763fb8a6f6e4 8eafc7bd411c e22f90bf71fe 9346d12ebcbe facd73b6fe77
edba68ba2273 2d9359a2785a b1987d488b4d 2394db1370e9 67da4d4a62cb 0e027c9e6bec 8eafc7bd411c
""".split()


def knobs(base=R.DEFAULTS, **kw):
    row = list(base) + [0] * (12 - len(base))
    names = {"time": 0, "act": 1, "shap": 2, "rpt": 3, "mix": 4, "tail": 5, "type": R.TYPE_SLOT, "tone": 7,
             "var": R.VAR_SLOT, "wide": 9, "blur": 10, "fdbk": 11}
    for name, value in kw.items():
        row[names[name]] = value
    return tuple(row)


def tempo(bpm):
    return (bpm * 24) << 8


BLOCKS = 1600
BASES = ((0x4000, 0x8000, 0x30000, 0x34000), (0x4000, 0x8000, 0x38000, 0x3c000))     # each FX2 slot's buffer, a core each


def feed(kind, seed):
    """Integer inputs, the same on every computer: noise, a full-scale square, bursts, near silence, silence."""
    rnd, l, r = random.Random(seed), [], []
    for i in range(BLOCKS * G.FRAMES):
        x, y = rnd.getrandbits(24) - G.Q, rnd.getrandbits(24) - G.Q
        if kind == 1:
            x, y = (G.Q - 1, -G.Q) if i // 200 % 2 else (-G.Q, -G.Q)
        elif kind == 2:
            x, y = (x >> i % 11025 // 600, 0) if i % 11025 < 9000 else (0, 0)
        elif kind == 3:
            x, y = x >> 16, y >> 17
        elif kind == 4:
            x = y = 0
        l.append(x)
        r.append(y)
    return l, r


def turning(rnd, style, t, v, plain):
    """Block -> knobs. style 0 holds one setting, 1 turns the knobs, 2 turns TYPE and VAR too."""
    pick = lambda: rnd.choice((0, 127, 64, rnd.randrange(128), rnd.randrange(128)))

    def row(old=None):
        z = [pick() if old is None or rnd.random() < .3 else old[i] for i in range(12)]
        z[0] = rnd.choice((0, 0, 1, 2, 5)) if old is None or rnd.random() < .1 else old[0]
        z[1], z[3], z[R.TYPE_SLOT], z[R.VAR_SLOT] = rnd.choice((127, 127, 90)), z[3] % 8, t, v
        z[4] = rnd.choice((127, 96, z[4]))
        if old is not None and style == 2:
            z[R.TYPE_SLOT], z[R.VAR_SLOT] = rnd.randrange(3), rnd.randrange(4)
        if plain:                       # no SHAP glide for a split to double, no frozen ring
            z[2], z[11] = min(z[2], 40) if old is None else old[2], min(z[11], 126)
        return tuple(z)

    rows, step = {0: row()}, rnd.choice((1, 7, 40, 200))
    for b in range(step, BLOCKS if style else 0, step):
        rows[b] = row(rows[b - step])
    return rows


def eights(turns, plain=False):
    """Eight instances and their tempos, `turns` times."""
    feeds = [feed(kind, 60 + kind) for kind in range(5)]
    for turn in range(turns):
        insts, bpms = [], []
        for n in range(8 * turn, 8 * turn + 8):
            rnd = random.Random(300 + n)
            rows = turning(rnd, (n // 12 + n) % (2 if plain else 3) if n >= 12 else 0, n % 3, n // 3 % 4, plain)
            l, r = feeds[(0, 1, 2, 0, 3, 1, 0, 2, 0, 1, 2, 4)[n % 12]]
            insts.append(G.Instance(l, r, knobs=rows[0], rows=rows, split=n * 7 % 16, core=n % 8 // 4))
            bpms.append(rnd.choice((90, 120, 174, 300)))
        yield insts, bpms


def run_eight(asm, insts, bpms, seed):
    images = [asm.image(extra=[(G.X, G.STATE_X[0], G.garbage(seed, G.STATE_X[1]))],
                        x=dict(zip(range(G.ALLOC_AT, G.ALLOC_AT + 8, 2), bases)), name=f"core{c}.mem")
              for c, bases in enumerate(BASES)]
    return G.run(asm, insts, image=images[0], image_b=images[1], pwords=[(k, 0x13, tempo(b)) for k, b in enumerate(bpms)])


def shipped_hashes(asm):
    out = []
    for insts, bpms in eights(3, plain=True):
        r = run_eight(asm, insts, bpms, G.SEEDS[0])
        out += [hashlib.sha256(struct.pack(f"<{2 * len(a)}i", *a, *b)).hexdigest()[:12]
                for k, (a, b) in enumerate(r.outputs) if not r.harness_word(k)]
    return out


def gate_eights(gate, asm):
    bad, runs, wet, seeds = [], 0, 0, 0
    for turn, (insts, bpms) in enumerate(eights(6)):
        first, second = (run_eight(asm, insts, bpms, seed) for seed in G.SEEDS)
        for k, inst in enumerate(insts):
            seeds += first.outputs[k] == second.outputs[k]
            if first.harness_word(k):
                continue
            runs += 1
            wet += first.outputs[k] != (inst.left, inst.right)
            want = R.render(inst.left, inst.right, inst.rows, split=inst.split, raw={0x13: tempo(bpms[k])},
                            base=BASES[k // 4][k % 4])
            if tuple(first.outputs[k]) != tuple(want[:2]):
                bad.append(8 * turn + k)
    gate(f"5 {runs} instances, four a core, bit for bit the model", runs == 42 and not bad and wet >= 30, f"({wet} wet; differ: {bad})")
    gate("5 the same from state filled with two seeds", seeds == 48, f"({seeds} of 48)")
    got = shipped_hashes(asm)
    off = [i for i, (a, b) in enumerate(zip(got, SHIPPED)) if a != b]
    gate("5 bit for bit 0.1.0 where its sound was kept", len(got) == len(SHIPPED) == 21 and not off, f"({len(got)} instances; differ: {off})")


def gate_extent(gate, asm):
    """The words two different fills leave alike are the ones it wrote."""
    n = 16 * 3000
    l, r = G.noise(n, 0.9, 7), G.noise(n, 0.9, 8)
    for core in (0, 1):
        for t, name in enumerate(R.TYPE_NAMES):
            y = []
            for seed in G.SEEDS:
                dump = asm.work / "y.bin"
                G.run(asm, [G.Instance(l, r, knobs=knobs(time=0, act=127, shap=127, mix=127, type=t, var=3), core=core)],
                      dirty=seed, extra=("-dumpcore", core, "-dumpy", f"1000,b000,{dump}"))
                y.append(struct.unpack(f"<{dump.stat().st_size // 4}I", dump.read_bytes()))
            wrote = [0x1000 + i - G.ALLOC_WORD for i, (a, b) in enumerate(zip(*y)) if a == b]
            gate(f"6 core {core}, {name}: writes only its share of the slot's buffer", wrote == list(range(BUFFER_WORDS)), f"({len(wrote)} words, +{wrote[0]}..+{wrote[-1]})")
    # dsp_host logs the X words of the 256-word block above the state after every block: init and proc leave them alone.
    fill, log = G.garbage(G.SEEDS[0], G.STATE_X[1]), asm.work / "x.txt"
    image, bad, blocks = asm.image(extra=[(G.X, G.STATE_X[0], fill)]), set(), 0
    for insts, bpms in eights(2):
        for inst, bpm in zip(insts, bpms):
            r = G.run(asm, [G.Instance(inst.left, inst.right, knobs=inst.knobs, rows=inst.rows, split=inst.split)], image=image,
                      pwords=[(0, 0x13, tempo(bpm))], extra=("-track", ",".join(f"{k:x}" for k in range(STATE_LAST + 1, 0x100)), "-trackout", log))
            at = int(re.search(r"r7 = X:0x([0-9a-f]+)", r.stdout).group(1), 16) - G.STATE_X[0] + STATE_LAST + 1
            for line in log.read_text().splitlines():
                bad |= {STATE_LAST + 1 + k for k, v in enumerate(map(int, line.split()[1:])) if v != fill[at + k]}
                blocks += 1
    gate(f"6 the X words above ${STATE_LAST:02x} stay as they were", blocks == 16 * BLOCKS and not bad, f"({blocks} blocks; written: {sorted(bad)})")


def climbed(blocks):
    """The dearest block a hill climb over some 2,000 random patterns found, with a trig split at 12: rows and tempo."""
    dials = ((0, 5), (127, 127, 0), (0,), (0, 7), (126, 127), (0,), (1, 2), (127,), (0,), (0, 127), (0, 127), (126,))
    q = random.Random(54489)
    return {b: tuple(q.choice(d) for d in dials) for b in range(0, blocks, 20)}, 250


def gate_cost(gate, asm):
    n = 16 * 1500
    l, r = G.noise(n, 0.9, 5), G.noise(n, 0.9, 6)
    worst, rnd = (0, ""), random.Random(8)
    cases = {f"{R.TYPE_NAMES[t]} {R.VAR_NAMES[v]}": dict(knobs=knobs(R.DEAREST, type=t, var=v)) for t in range(3) for v in range(4)}
    for k in range(6):
        cases[f"moving {k}"] = dict(rows=turning(rnd, 1 + k % 2, k % 3, 3, False))
    for name, kw in cases.items():
        for split in (None, 1, 5, 8, 12, 15):
            worst = max(worst, (G.run(asm, [G.Instance(l, r, **kw)], split=split).meter, f"{name}, split {split or 0}"))
    rows, bpm = climbed(1500)
    meter = G.run(asm, [G.Instance(l, r, rows=rows)], split=12, pwords=[(0, 0x13, tempo(bpm))]).meter
    worst = max(worst, (meter, "climbed, split 12"))
    gate(f"7 the dearest block stays within the {DECLARED} instructions a sample declared", worst[0] <= DECLARED, str(worst))


def main():
    G.require_tools(HERE)
    gate = G.Gates("grainbox")
    with G.workdir("grainbox-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            t = int(sys.argv[sys.argv.index("--type") + 1]) if "--type" in sys.argv else 0
            v = int(sys.argv[sys.argv.index("--var") + 1]) if "--var" in sys.argv else 3
            for path in G.render_fx_audit(asm, plan, renders, knobs(R.DEAREST, type=t, var=v)):
                print(path.name, flush=True)
            return

        if "--stamp" in sys.argv:
            got = shipped_hashes(G.assemble(pathlib.Path(sys.argv[sys.argv.index("--stamp") + 1]).resolve(), work))
            print("\n".join(" ".join(got[i:i + 7]) for i in range(0, len(got), 7)))
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=FORMS)
        gate("1 decodes as written: signed mpy/mac, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)]
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)] + [l for l in set(labels) if labels.count(l) > 1]
        gate("1 no label is a prefix of another, case-blind (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        # Every modifier register proc sets to a modulus is linear again where proc returns (gbzz): the code that
        # runs after an effect addresses with them (every published effect resets them; dsp_host cannot hear it).
        text = SOURCE.read_text()
        bent = sorted(set(re.findall(r"move\s+#>?\$(?!ffffff)[0-9a-fA-F]+,(m[0-7])", text)))
        tail = text[text.index("\ngbzz:"):]
        tail = tail[:tail.index("rts")]
        unreset = [m for m in bent if not re.search(r"move\s+#>?\$ffffff," + m + r"\b", tail)]
        gate("1 proc leaves every modifier register it bends linear again (" + ", ".join(bent) + ")", bool(bent) and not unreset, str(unreset))
        # lua (Rn+aa) takes a 7-bit signed offset: dsp_asm wraps a larger one without a word (a table at $58
        # read 40 words below r7 before this gate).
        far = [l.strip() for l in text.splitlines() if re.search(r"\blua\s+\(r[0-7]\+\$([0-9a-fA-F]+)\)", l)
               and int(re.search(r"\(r[0-7]\+\$([0-9a-fA-F]+)\)", l).group(1), 16) > 0x3f]
        gate("1 every lua (Rn+aa) offset is within its 7 bits (at most $3f)", not far, "; ".join(far))
        # The cost pass's build of 6 December 2026 stopped the DSP on a unit (TESTING.md); the cause was never found.
        # What it brought in that no unit has run since stays out.
        risky = [l.strip() for l in text.splitlines() if re.search(r"^\s+brk|^\s+(?!move)\w+\s+\S+\s.*\(r[0-7]\+n[0-7]\)|,[rnm]6\b|\(r6\)[+-]", l)]
        gate("1 no brk, no (Rn+Nn) beside an ALU operation and no write to r6, n6 or m6", not risky, "; ".join(risky[:4]))
        # A frozen writer rests outside the ring's modulus; the chip defines a modulo update only inside it, and the
        # emulator leaves the register alone, so no render can show it.
        rest = text.partition("#>15315,a")[2].partition("gbwf:")[0]
        gate("1 a frozen writer's address register steps linear", bool(re.search(r"#>\$ffffff,m4\b", rest)))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$81)", bool(offsets) and offsets[-1] <= STATE_LAST, f"(highest ${offsets[-1]:02x})")

        # 2. bit for bit the model
        n = 16 * 3000
        nl, nr = G.noise(n, 0.6, 1), G.noise(n, 0.6, 2)
        tl = [a + b for a, b in zip(G.tone(220, 0.4, n), G.noise(n, 0.1, 3))]

        def same(name, inst, raw=None, **kw):
            r = G.run(asm, [inst], split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"),
                      image=kw.get("image"))
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw, base=kw.get("base", 0x4000))
            gate.same(name, r.outputs[0], want[:2])
            return r

        def tempo_words(bpm):
            return dict(pwords=[(0, 0x13, tempo(bpm))], raw={0x13: tempo(bpm)})

        meters = {}
        for t, tname in enumerate(R.TYPE_NAMES):
            for v, vname in enumerate(R.VAR_NAMES):
                row = knobs(time=0, act=127, rpt=3, shap=64, type=t, var=v)
                meters[tname + vname] = same(f"2 {tname} {vname} looping at every slice", G.Instance(tl, nl, knobs=row)).meter
        for bpm in (90, 120, 174):
            same(f"2 the defaults at {bpm} BPM", G.Instance(nl, nr, knobs=R.DEFAULTS), **tempo_words(bpm))
        rows, block = {0: knobs(time=1, act=110)}, 40
        for slot, values in (("time", (0, 5, 4, 1)), ("act", (0, 127, 100)), ("shap", (0, 127, 40)), ("rpt", (0, 7, 2)),
                             ("mix", (0, 127, 100)), ("type", (1, 2, 0)), ("var", (1, 2, 3, 0)),
                             ("tone", (0, 90)), ("wide", (127, 60)), ("blur", (127, 30)), ("fdbk", (126, 0))):
            for value in values:
                rows[block] = knobs(rows[max(rows)], **{slot: value})
                block += 120
        same("2 every knob swept while glitching", G.Instance(nl, nr, rows=rows))
        long_n = 16 * 14000
        ll, lr = G.noise(long_n, 0.6, 5), G.noise(long_n, 0.6, 6)
        for time, label in ((4, "1/4"), (5, "1/2")):
            same(f"2 TIME {label} at 120 BPM: glitches on its grid, through every chunk of the slice",
                 G.Instance(ll, lr, knobs=knobs(time=time, act=64)), **tempo_words(120))
        for t, tname in ((2, "SPARK"), (0, "CLOUD")):
            same(f"2 {tname}, TIME 1/2 at 30 BPM: 32 chunks, each within the ring's reach",
                 G.Instance(ll, lr, knobs=knobs(time=5, act=127, rpt=1, type=t, var=1)), **tempo_words(30))
        frz2 = list(knobs(time=4, rpt=0, act=40, type=1))
        frz2[5] = 127
        same("2 TAIL 127, TIME 1/4, RPT 1: a glitch due while the tail froze the ring ends it and records again",
             G.Instance(ll, lr, knobs=tuple(frz2)), **tempo_words(95))
        for t, tname in enumerate(R.TYPE_NAMES):
            rows2 = {0: knobs(R.DEAREST, type=t, time=1, act=110), 400: knobs(R.DEAREST, type=t, time=1, act=0)}
            same(f"2 {tname}: TONE open, WIDE, BLUR and FDBK 126 at full, textures then a tail", G.Instance(tl, nl, rows=rows2))
            rows3 = {0: knobs(type=t, time=1, act=127, fdbk=90, tone=40), 300: knobs(type=t, time=1, act=127, fdbk=127, tone=40),
                     600: knobs(type=t, time=1, act=127, fdbk=60, tone=0)}
            same(f"2 {tname}: TONE dark, FDBK 90, then 127 freezes the ring mid-texture, then 60 records again",
                 G.Instance(tl, nl, rows=rows3))
        same("2 a tempo change while playing (raw word every call)", G.Instance(nl, nr, knobs=knobs(time=0, act=127)),
             pwords=[(0, 0x13, tempo(140))], raw={0x13: tempo(140)})
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        word = (127 << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=knobs(act=127, time=0)),
             pwords=[(0, 1, word)], raw={1: word})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows)])
        same("2 an FX1-sized slot passes the track dry", G.Instance(nl, nr, knobs=knobs(act=127, time=0)),
             image=asm.image(x={G.ALLOC_AT: 0x2000}, name="fx1"), base=0x2000)

        # 3. silence
        z = [0] * n
        for t, tname in enumerate(R.TYPE_NAMES):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs(R.DEAREST, type=t))], tag="zero").outputs
            gate(f"3 {tname}: silence in, silence out at the dearest setting", not any(l + r))
        # 5 s: at the dearest setting FDBK keeps the grains circulating while TAIL 127 fades (about 3 s to -60 dB, then
        # cut at -72 dB), so the tail must end in exact silence within that, not within 3 s.
        m = G.FS * 5
        x = G.burst(4410, m)
        (l, r), = G.run(asm, [G.Instance(x, x, knobs=knobs(R.DEAREST, type=1))], tag="tail").outputs
        gate("3 a burst's tail ends in exact silence, FDBK and TAIL at their longest", not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        stop = [v if i < G.FS else 0 for i, v in enumerate(G.noise(G.FS * 8, 0.6, 4))]
        for t, tname in enumerate(R.TYPE_NAMES):
            frow = list(knobs(R.DEAREST, type=t, time=2, act=40))
            frow[5] = 127
            (l, r), = G.run(asm, [G.Instance(stop, stop, knobs=tuple(frow))], tag="stop").outputs
            gate(f"3 {tname}: falls silent within 6 s after the input stops, TAIL 127", not any(l[G.FS * 7:] + r[G.FS * 7:]))

        quiet = [v if i < G.FS * 2 else 0 for i, v in enumerate(G.noise(16 * (G.FS * 7 // 16), 0.6, 7))]
        for t, tname in enumerate(R.TYPE_NAMES):
            for v, vname in enumerate(R.VAR_NAMES):
                q = knobs(time=4, act=64, type=t, var=v)
                q = q[:5] + (127,) + q[6:]
                r = G.run(asm, [G.Instance(quiet, quiet, knobs=q)], pwords=[(0, 0x13, tempo(95))], tag="quiet")
                want = R.render(quiet, quiet, {0: q}, raw={0x13: tempo(95)})
                (l, rr), = r.outputs
                ok = (l, rr) == tuple(want[:2]) and not any(l[int(G.FS * 6.2):] + rr[int(G.FS * 6.2):])
                gate(f"3 {tname} {vname}: TIME 1/4, TAIL 127, 95 BPM: bit for bit, and silent 4.2 s after the input stops", ok)

        # 4. cost: also at the dearest setting and on TAIL's ring-freeze path (TIME 1/4, RPT 1, TAIL 127)
        for t, tname in enumerate(R.TYPE_NAMES):
            meters["dear " + tname] = G.run(asm, [G.Instance(tl, nl, knobs=knobs(R.DEAREST, type=t))], tag="dear").meter
            frz = list(knobs(R.DEAREST, type=t, time=4, rpt=0, act=40))
            frz[5] = 127
            meters["freeze " + tname] = G.run(asm, [G.Instance(tl, nl, knobs=tuple(frz))], tag="freeze").meter
        print("[INFO] cycle meter, looping at every slice: " + ", ".join(f"{k} {v}" for k, v in meters.items()))
        gate_eights(gate, asm)
        gate_extent(gate, asm)
        gate_cost(gate, asm)
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
