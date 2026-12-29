#!/usr/bin/env python3
"""Scat Johnson's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--mode N]

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot). Knobs arrive as value << 16; MODE is slot 6 (bits 16-23
of r6+$c); the tempo word, tempo24 << 8, is r6+$13 and the trig word r6+$12 (bit 15 in a trig's frame). What
this cannot see: the composed image, the real dispatcher and allocator, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac x0,y1, no rep, no mpysu/macsu), no label is a
     prefix of another (case-blind), the state stays inside X:(r7+$00..$5f), and proc returns with every
     modifier register it set to a modulus linear again.
  2. Bit for bit the model: every MODE at a dense setting, the defaults at three tempos, every SIZE and LEN,
     every knob swept while events play, a tempo change while playing, a 5-frame trig split every block with a
     trig word every frame, a knob word carrying an LFO's fraction bits, garbage state before init, state from
     two seeds, and an FX1-sized slot (dry).
  3. Silence in is exact silence out; DENS 0 and MIX 0 each leave the track bit for bit; after the input stops
     every event ends and the output falls silent.
  4. The cycle meter, printed for TESTING.md: every MODE, the dearest setting, the listen arm.
"""
import pathlib
import re
import subprocess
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
STATE_LAST = 0x5f
NAMES = {n.lower(): i for i, n in enumerate(R.KNOBS)}
TRIG = 0x008000     # bit 15 of the DSP word at FX2 r6+$12, as measured for SHRED


def knobs(base=R.DEFAULTS, **kw):
    row = list(base) + [0] * (12 - len(base))
    for name, value in kw.items():
        row[NAMES[name]] = value
    return tuple(row)


def tempo(bpm):
    return (bpm * 24) << 8


def words(bpm, trig=False):
    raw = {0x13: tempo(bpm)}
    if trig:
        raw[0x12] = TRIG
    return dict(pwords=[(0, k, v) for k, v in raw.items()], raw=raw)


def panel_cases(work, asm, gate):
    """Compare the LCD's actual pixels against the audio model over several passes."""
    exe = work / "panel_test"
    subprocess.run(["cc", "-std=c99", "-O2", str(HERE / "panel_test.c"), "-o", str(exe)], check=True)
    queries, expected = [], bytearray()
    for mode in range(3):
        for length in (*range(1, 65), 65, 99, 100, 127):
            for size in range(6):
                duration = (length + size * 3) % 8
                d, m = R.SIZE_DM[size]
                seed, dens, vary = (length * 13 + size) & 127, (0, 32, 127, 92, 75, 43)[size], (length*5) & 127
                row = knobs(mode=mode+3, swap=length, seed=seed, dens=dens, size=size, len=duration, vary=vary)
                model = R.Model()
                model.call([(100, 100)]*16, R.pblock(row, {0x13: tempo(120)}), stopped=1)
                x = model.x
                for _ in range(3):
                    # The step boundary itself advances one tick before deciding.
                    carry = max(0, (x[0x11]-x[0x10])*m-x[0x25]-1) if x[0xf] else 0
                    queries.append(f"{length} {seed} {dens} {mode} {size} {duration} {vary} {carry}\n")
                    for i in range(length):
                        x[9] = i
                        model.tick(True)
                        expected.append(int(x[0xf] and x[0x10] == x[0x25] == 0))
                        for _ in range(d-1):
                            model.tick(False)
    actual = subprocess.check_output([exe], input="".join(queries).encode())
    gate(f"FX2 map matches {len(expected)} event decisions including carry across wraps", actual == expected)

    # Route the stream output to the dry right word. At 300 BPM a step is
    # 2205 samples. Four-step repeats over STPS 3 leave 0,1,2,3 ticks across
    # successive wraps. The first call holds STOP. The stream lags one call.
    lane = asm.image(x={0x207: 0, **{0x7fb1+4*k: 0x80 for k in range(16)},
                        **{0x7fb2+4*k: 0x81 for k in range(16)}}, name="position")
    row = knobs(mode=3, dens=127, vary=0, size=4, len=0, mix=0, swap=3)
    left = [0x100001] + [0x100000]*(16*5000-1)
    sig = G.Instance(left, [0]*len(left), knobs=row)
    l, r = G.run(asm, [sig], image=lane, pwords=words(300)["pwords"]).outputs[0]
    stream = r[::16]
    changes = [(i, w) for i, w in enumerate(stream) if i >= 2 and stream[i-1] != w]
    want = [(2+(i*2205+15)//16, i%3+1+256*((i//3)%4)) for i in range(37)]
    gate("LCD stream follows 37 steps, writes one halfword only", changes == want and l == left and
         all(not a for i,a in enumerate(r) if i%16), str(changes[:5]))


def main():
    G.require_tools(HERE)
    gate = G.Gates("scat-johnson")
    with G.workdir("scat-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            m = int(sys.argv[sys.argv.index("--mode") + 1]) if "--mode" in sys.argv else 1
            for path in G.render_fx_audit(asm, plan, renders, knobs(R.DEAREST, mode=m)):
                print(path.name, flush=True)
            return

        panel_cases(work, asm, gate)

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        text = SOURCE.read_text()
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", text, re.M)]
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)] + [l for l in set(labels) if labels.count(l) > 1]
        gate("1 no label is a prefix of another, case-blind (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        bent = sorted(set(re.findall(r"move\s+#>?\$(?!ffffff)[0-9a-fA-F]+,(m[0-7])", text)))
        tail = text[text.index("\nsjzz:"):]
        tail = tail[:tail.index("rts")]
        unreset = [m for m in bent if not re.search(r"move\s+#>?\$ffffff," + m + r"\b", tail)]
        gate("1 proc leaves every modifier register it bends linear again (" + ", ".join(bent) + ")", bool(bent) and not unreset, str(unreset))
        far = [l.strip() for l in text.splitlines() if re.search(r"\blua\s+\(r[0-7]\+\$([0-9a-fA-F]+)\)", l)
               and int(re.search(r"\(r[0-7]\+\$([0-9a-fA-F]+)\)", l).group(1), 16) > 0x3f]
        gate("1 every lua (Rn+aa) offset is within its 7 bits (at most $3f)", not far, "; ".join(far))
        offsets = G.state_offsets(text)
        gate("1 state inside X:(r7+$00..$5f)", bool(offsets) and offsets[-1] <= STATE_LAST, f"(highest ${offsets[-1]:02x})")

        # 2. bit for bit the model
        n = 16 * 6000
        nl, nr = G.noise(n, 0.6, 1), G.noise(n, 0.6, 2)
        tl = [a + b for a, b in zip(G.tone(220, 0.4, n), G.noise(n, 0.1, 3))]

        def same(name, inst, raw=None, **kw):
            r = G.run(asm, [inst], split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"),
                      image=kw.get("image"))
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw, base=kw.get("base", 0x4000))
            gate.same(name, r.outputs[0], want[:2])
            return r

        meters = {}
        dense = knobs(dens=110, size=1, len=2, vary=64, ptch=100, rev=60, filt=20, swap=90)
        for m, mname in enumerate(R.MODE_NAMES):
            meters[mname] = same(f"2 {mname} at a dense setting, 120 BPM", G.Instance(tl, nl, knobs=knobs(dense, mode=m)),
                                 **words(120)).meter
        # A step mode with STPS 0/16 must sound exactly like its original
        # counterpart without SWAP. Exercise loops shorter than LEN as well.
        for mode in range(3):
            old = knobs(dense, mode=mode, swap=0)
            expected = G.run(asm, [G.Instance(tl, nl, knobs=old)], pwords=words(120)["pwords"]).outputs[0]
            for length in (0, 16):
                row = knobs(old, mode=mode+3, swap=length)
                result = G.run(asm, [G.Instance(tl, nl, knobs=row)], pwords=words(120)["pwords"])
                gate.same(f"STPS {length} matches {R.MODE_NAMES[mode]} with SWAP 0", result.outputs[0], expected)
        for length in (1, 7, 15, 23, 64, 127):
            row = knobs(dense, mode=5, swap=length, dens=52, len=0, size=0)
            same(f"F.STP {length} steps, 300 BPM", G.Instance(tl, nr, knobs=row), **words(300))
        for bpm in (90, 120, 174):
            same(f"2 the defaults at {bpm} BPM", G.Instance(nl, nr, knobs=R.DEFAULTS), **words(bpm))
        for s, sname in enumerate(R.SIZE_LABELS):
            same(f"2 SIZE {sname}, DENS 127, 140 BPM", G.Instance(nl, nr, knobs=knobs(dense, dens=127, size=s, mode=1)), **words(140))
        for ln, lname in enumerate(R.LEN_LABELS):
            same(f"2 LEN {lname}, 160 BPM", G.Instance(nl, nr, knobs=knobs(dense, len=ln, mode=1)), **words(160))
        rows, block = {0: knobs(dense, mode=1)}, 40
        for slot, values in (("seed", (5, 77, 0)), ("dens", (0, 127, 100)), ("size", (0, 5, 3)), ("len", (0, 7, 2)),
                             ("gate", (0, 127, 40)), ("mix", (0, 127, 64)), ("mode", (0, 2, 1)), ("vary", (127, 0)),
                             ("ptch", (0, 127, 64)), ("rev", (127, 30)), ("filt", (0, 127, 64)), ("swap", (127, 0))):
            for value in values:
                rows[block] = knobs(rows[max(rows)], **{slot: value})
                block += 150
        same("2 every knob swept while events play", G.Instance(nl, nr, rows=rows), **words(120))
        same("2 a tempo change while playing (raw word every call)", G.Instance(nl, nr, knobs=knobs(dense, mode=1)), **words(140))
        same("2 a trig split every block, a trig word every frame", G.Instance(nl, nr, rows=rows), split=5, **words(120, trig=True))
        same("2 a trig word every frame without a split", G.Instance(nl, nr, knobs=knobs(dense, mode=1)), **words(100, trig=True))
        word = (110 << 16) | 0xb700
        raw = {0x13: tempo(120), 1: word}
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=knobs(dense, mode=1)),
             pwords=[(0, k, v) for k, v in raw.items()], raw=raw)
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a, **words(120))
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows)], pwords=[(0, 0x13, tempo(120))])
        gap = [v if i < G.FS or i >= G.FS * 6 else 0 for i, v in enumerate(G.noise(G.FS * 8, 0.6, 5))]
        same("2 a trig word every frame through 5 s of silence and back (the cycle restarts on the first hit)",
             G.Instance(gap, gap, knobs=knobs(dense, mode=1)), split=5, **words(120, trig=True))
        # the transport through the base's stream (ot_dsp_effects): the gate's lane names the block's first input
        # word as the in-block (host bank X:$207 = 0, every slot's record), so the input's bit 0 is the stopped
        # flag, block by block (no split: the one call reads the block as the host wrote it)
        lane = asm.image(x={0x207: 0, **{0x7fb1 + 4 * k: 0x80 for k in range(16)}}, name="stream")
        sl, sr = G.noise(G.FS * 5, 0.6, 6), G.noise(G.FS * 5, 0.6, 7)

        def flagged(sig, stopped):
            out = list(sig)
            for b in range(0, len(out), 16):
                out[b] = (out[b] & ~1) | int(stopped(b // 16))
            return out

        def same_stream(name, left, row, trig, stream=True):
            w = words(120, trig=trig)
            r = G.run(asm, [G.Instance(left, sr, knobs=row)], image=lane, pwords=w["pwords"], tag="lane")
            gate.same(name, r.outputs[0], R.render(left, sr, {0: row}, raw=w["raw"], stream=stream)[:2])

        # An audible boundary in the actual DSP, independent of the model. With one silent
        # channel each mono repeat ducks the other. At full density and minimum LEN
        # it begins two steps after PLAY, then every four. Only the first block is
        # stopped. No further trigs can hide a clock that loses a fraction each tick.
        frames = 16 * 20000
        level = 1 << 20
        left = [level + 1] + [level] * (frames - 1)
        row = knobs(dens=127, size=4, len=0, vary=0, mix=127)
        sig = G.Instance(left, [0] * frames, knobs=row)
        wave = G.run(asm, [sig], image=lane, pwords=words(134)["pwords"], tag="grid").outputs[0][0]
        edges = [i for i in range(1, frames) if wave[i] < level * .99 <= wave[i - 1]]
        # Round each absolute deadline down to a sample, then up to the next dispatch.
        due = [16 + ((k * 15 * G.FS // 134 + 15) // 16) * 16 for k in range(2, 66, 4)]
        gate("2 134 BPM, continuous loop: every repeat lands in the correct DSP block",
             edges == due, str([i - j for i, j in zip(edges, due)]))

        # A late first hit on a loop track must move the following boundaries by
        # the same amount, even when PLAY arrived first. Use the actual frame bit
        # and a nonzero sample offset in a split call. Count ticks, not gated hits.
        for size, d in ((0, 4), (2, 3), (4, 1)):
            model = R.Model()
            p = R.pblock(knobs(size=size, dens=0), {0x13: tempo(134)})
            model.call([(0, 0)] * 16, p, stopped=1)
            for _ in range(25):
                model.call([(0, 0)] * 16, p, stopped=0)
            hit = {**p, 0x12: 0x008500}
            model.call([(0, 0)] * 5, hit, a=0)
            model.call([(0, 0)] * 11, hit, a=1)
            deadlines = []
            model.tick = lambda step: deadlines.append(sample)
            calls = range(11, 40 * G.FS, 16)
            for sample in calls:
                model.call([(0, 0)] * 16, p)
            # Derive the number of expected ticks independently. A clock that
            # stops early can still agree with a prefix of the expected sequence.
            want = []
            while True:
                due = (len(want) + 1) * 15 * G.FS // (134 * d)
                if due > calls[-1]:
                    break
                want.append(due)
            gate(f"3 {d} ticks per step after a late trig: every tick within one call for 40 seconds",
                 len(deadlines) == len(want) and all(0 <= got - due < 16 for got, due in zip(deadlines, want)),
                 f"{len(deadlines)} of {len(want)} expected ticks")

        bps = G.FS / 16
        twice = flagged(sl, lambda b: 1.5 * bps <= b < 2.2 * bps or 3.7 * bps <= b < 3.76 * bps)
        for trig, how in ((False, "no trigs: the cycle starts as the transport runs"),
                          (True, "a trig word every frame: the first hit after STOP is step 0")):
            same_stream(f"2 the stream, STOP and PLAY twice, {how}", twice, knobs(dense, mode=1), trig)
        hush = flagged([0 if 1.5 * G.FS <= i < 2.9 * G.FS else v for i, v in enumerate(sl)],
                       lambda b: 1.5 * bps <= b < 2.9 * bps)
        for trig, how in ((False, "no trigs"), (True, "a trig word every frame")):
            same_stream(f"2 the stream, a silent 1.4 s stop then PLAY with SWAP, {how}", hush,
                        knobs(dense, mode=1, swap=127), trig)
        long = G.noise(G.FS * 8, 0.6, 8)
        hush5 = flagged([0 if 1.5 * G.FS <= i < 6.2 * G.FS else v for i, v in enumerate(long)],
                        lambda b: 1.5 * bps <= b < 6.2 * bps)
        for trig, how in ((False, "no trigs"), (True, "a trig word every frame")):
            w = words(120, trig=trig)
            r = G.run(asm, [G.Instance(hush5, long, knobs=knobs(dense, mode=1, swap=127))], image=lane, pwords=w["pwords"], tag="lane")
            gate.same(f"2 the stream, a silent 4.7 s stop (past the 4 s rule) then PLAY, {how}", r.outputs[0],
                      R.render(hush5, long, {0: knobs(dense, mode=1, swap=127)}, raw=w["raw"], stream=True)[:2])
        same_stream("2 the stream running all along gives what no lane gives", flagged(sl, lambda b: 0),
                    knobs(dense, mode=1), False, stream=False)
        same("2 an FX1-sized slot passes the track dry", G.Instance(nl, nr, knobs=knobs(dense, mode=1)),
             image=asm.image(x={G.ALLOC_AT: 0x2000}, name="fx1"), base=0x2000, **words(120))

        # 3. silence and passthrough
        z = [0] * n
        for m, mname in enumerate(R.MODE_NAMES):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs(R.DEAREST, mode=m))], tag="zero").outputs
            gate(f"3 {mname}: silence in, silence out at the dearest setting", not any(l + r))
        for name, row in (("DENS 0", knobs(dense, dens=0, mode=1)), ("MIX 0", knobs(dense, mix=0, mode=1))):
            (l, r), = G.run(asm, [G.Instance(nl, nr, knobs=row)], pwords=[(0, 0x13, tempo(120))], tag="pass").outputs
            gate(f"3 {name} leaves the track bit for bit", (l, r) == (nl, nr))
        stop = [v if i < G.FS * 2 else 0 for i, v in enumerate(G.noise(G.FS * 8, 0.6, 4))]
        for m, mname in enumerate(R.MODE_NAMES):
            (l, r), = G.run(asm, [G.Instance(stop, stop, knobs=knobs(R.DEAREST, mode=m, len=7))],
                            pwords=[(0, 0x13, tempo(60))], tag="stop").outputs
            gate(f"3 {mname}: falls silent within 6 s after the input stops, LEN 16 at 60 BPM", not any(l[G.FS * 7:] + r[G.FS * 7:]))

        # 3b. long slices: a capture that reached the ring's limit is still the repeats' source (a review found
        # every repeat at SIZE 1/4 under ~167 BPM gated to 32 samples, the model alike, so only this can see it)
        for size, bpm in ((5, 120), (4, 60)):
            model, gates = R.Model(), []
            start = model.start_unit
            def spy(model=model, start=start, gates=gates):
                start()
                if model.x[0x10] >= 1:
                    gates.append((model.x[0x15], model.x[0x19]))
            model.start_unit = spy
            p = R.pblock(knobs(dense, mode=1, size=size), {0x13: tempo(bpm)})
            for b in range(0, len(nl) - 16, 16):
                model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), p)
            gate(f"3 SIZE {R.SIZE_LABELS[size]} at {bpm} BPM: every repeat plays its captured slice, not a 32-sample blip",
                 bool(gates) and all(src > 0 and g > 32 for src, g in gates))

        # 3c. the read head stays within one ring length of its anchor: the chip's modulo addressing wraps an
        # offset only once, so past +-R it reads outside the ring (#2756: SIZE 1/4 stopped the DSP on a unit).
        # The output cannot show it, the gate being closed by then, so this watches the model's head.
        for size, bpm, ptch, rev in ((5, 120, 64, 0), (5, 160, 64, 0), (5, 120, 127, 0), (5, 120, 127, 127),
                                     (4, 60, 127, 64), (3, 30, 127, 64), (5, 120, 0, 127)):
            model, far = R.Model(), [0]
            sample = model.sample
            def watch(left, right, listen, model=model, sample=sample, far=far):
                out = sample(left, right, listen)
                far[0] = max(far[0], abs(model.x[0x17]) + 1)
                return out
            model.sample = watch
            p = R.pblock(knobs(dense, dens=127, mode=1, size=size, len=7, ptch=ptch, rev=rev), {0x13: tempo(bpm)})
            for b in range(0, len(nl) - 16, 16):
                model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), p)
            gate(f"3 SIZE {R.SIZE_LABELS[size]} at {bpm} BPM, PTCH {ptch}, REV {rev}: the read head stays within "
                 f"one ring length of its anchor (furthest {far[0]} of {R.R})", far[0] <= R.R)

        # 3d. after four seconds of silence the first hit is step 0 of the cycle, wherever the free-running grid
        # stood: before, a hit in the first half of a step played as step 15 (stop, wait, PLAY shifted the pattern)
        late = []
        for wait in range(0, 5513, 401):            # 5513 samples a 1/16 step at 120 BPM: every phase of it
            model = R.Model()
            quiet, hit = R.pblock(knobs(dense, mode=1), {0x13: tempo(120)}), R.pblock(knobs(dense, mode=1), {0x13: tempo(120), 0x12: TRIG})
            for b in range(0, G.FS * 5 + wait, 16):
                model.call([(0, 0)] * 16, quiet)
            model.call(list(zip(nl[:16], nr[:16])), hit, a=1)
            if model.x[0x09] != 0:
                late.append((wait, model.x[0x09]))
        gate("3 after 4 s of silence the first hit starts the cycle at step 0, at every phase of the grid", not late, str(late))

        # 3f. STOP then PLAY starts the cycle again (the stream): the output after PLAY is the same wherever the
        # cycle stood at STOP, with no trigs, and with a trig every step whose first hit lands while the stream
        # still says stopped (it runs about three frames behind)
        row = knobs(dense, mode=1, swap=0)
        quiet, hit = R.pblock(row, {0x13: tempo(120)}), R.pblock(row, {0x13: tempo(120), 0x12: TRIG})
        step = 5512                                  # a 1/16 at 120 BPM, whole blocks of 16 frames apart
        for trigs, lag, name in ((False, 0, "no trigs"), (True, 3, "a trig every step, the stream 3 frames late")):
            outs = []
            for played in (G.FS, G.FS * 137 // 100, G.FS * 181 // 100):
                model = R.Model()
                for b in range(0, played // 16 * 16, 16):
                    model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), hit if trigs and b % step < 16 else quiet, stopped=0)
                for b in range(0, G.FS // 2, 16):
                    model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), quiet, stopped=1)
                out = []
                for k, b in enumerate(range(0, G.FS * 2, 16)):
                    out += model.call(list(zip(tl[b:b + 16], nl[b:b + 16])), hit if trigs and b % step < 16 else quiet,
                                      stopped=int(k < lag))
                outs.append(out)
            gate(f"3 STOP then PLAY, {name}: the same output after PLAY wherever the cycle stood at STOP",
                 outs[0] == outs[1] == outs[2], str([sum(a != b for a, b in zip(outs[0], o)) for o in outs[1:]]))

        # 3g. PLAY gives the same output however long the stop and its silence lasted (under 1 s, over 1 s, over
        # 4 s: the silence rules), with SWAP on, the first hit 3 frames before, with, or 3 frames after the flag
        row = knobs(dense, mode=1, swap=127)
        quiet, hit = R.pblock(row, {0x13: tempo(120)}), R.pblock(row, {0x13: tempo(120), 0x12: TRIG})
        for lag in (-3, 0, 3):
            outs = []
            for stop in (G.FS * 3 // 10, G.FS * 3 // 2, G.FS * 5):
                model = R.Model()
                for b in range(0, G.FS, 16):
                    model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), quiet, stopped=0)
                for b in range(0, stop + max(0, -lag) * 16, 16):
                    model.call([(0, 0)] * 16, quiet, stopped=int(b < stop))
                out = []
                for k, b in enumerate(range(0, G.FS * 2, 16)):
                    out += model.call(list(zip(tl[b:b + 16], nl[b:b + 16])), quiet if k else hit, stopped=int(k < lag))
                outs.append(out)
            gate(f"3 PLAY after a silent stop of 0.3, 1.5 and 5 s, the first hit {lag:+d} frames from the flag: the same output",
                 outs[0] == outs[1] == outs[2], str([sum(a != b for a, b in zip(outs[0], o)) for o in outs[1:]]))

        # 3h. a hit while stopped (the track's key by hand), then PLAY: the same output as with no such hit, but
        # for the release of an event still sounding at PLAY
        row = knobs(dense, mode=1, swap=127)
        quiet, hit = R.pblock(row, {0x13: tempo(120)}), R.pblock(row, {0x13: tempo(120), 0x12: TRIG})
        outs = []
        for at in (None, G.FS // 10, G.FS * 3 // 2, G.FS * 29 // 10):
            model = R.Model()
            for b in range(0, G.FS, 16):
                model.call(list(zip(nl[b:b + 16], nr[b:b + 16])), quiet, stopped=0)
            for b in range(0, G.FS * 3, 16):
                played = at is not None and at <= b < at + 4410
                model.call(list(zip(tl[b:b + 16], tl[b:b + 16])) if played else [(0, 0)] * 16,
                           hit if played and b - at < 16 else quiet, stopped=1)
            out = []
            for k, b in enumerate(range(0, G.FS * 2, 16)):
                out += model.call(list(zip(tl[b:b + 16], nl[b:b + 16])), quiet if k else hit, stopped=0)
            outs.append(out[128:])
        gate("3 a hit played 0.1, 1.5 and 2.9 s into a 3 s stop, then PLAY: the same output as without it",
             outs[0] == outs[1] == outs[2] == outs[3], str([sum(a != b for a, b in zip(outs[0], o)) for o in outs[1:]]))

        # 3e. a repeat starts only with its gate closed: a unit's end lands up to a call after the release was
        # due, and a trig (swing, micro timing) can end a step early, so the head jumped with the gate up to a
        # third open, a click on the unit (defaults: 32 of 49 restarts with a trig every step)
        for swing in (0, 600, 1500):
            for name, row in (("the defaults", R.DEFAULTS), ("RAND DENS 127 LEN 8", knobs(dense, dens=127, mode=1, len=5))):
                model, open_at = R.Model(), []
                start = model.start_unit
                def spy(model=model, start=start, open_at=open_at):
                    if model.x[0x0f] and model.x[0x10] >= 1 and model.x[0x1e]:
                        open_at.append(model.x[0x1e])
                    start()
                model.start_unit = spy
                step = G.FS * 60 / 120 / 4
                trigs = sorted(int(k * step + (swing if k % 2 else 0)) for k in range(int(len(nl) / step) + 1))
                q, t = R.pblock(row, {0x13: tempo(120)}), R.pblock(row, {0x13: tempo(120), 0x12: TRIG})
                i = ti = 0
                while i < len(nl):
                    while ti < len(trigs) and trigs[ti] < i:
                        ti += 1
                    hit = ti < len(trigs) and trigs[ti] == i
                    nxt = trigs[ti + hit] if ti + hit < len(trigs) else len(nl)
                    b = min(16, nxt - i, len(nl) - i)
                    model.call(list(zip(nl[i:i + b], nr[i:i + b])), t if hit else q, a=1)
                    i += b
                gate(f"3 {name}, a trig every step, swing +{swing}: every repeat starts with the gate closed",
                     not open_at, f"{len(open_at)} open, widest {max(open_at or [0]) / 0x800000:.2f}")

        # 4. cost
        for m, mname in enumerate(R.MODE_NAMES):
            meters["dear " + mname] = G.run(asm, [G.Instance(tl, nl, knobs=knobs(R.DEAREST, mode=m))],
                                            pwords=[(0, 0x13, tempo(300))], tag="dear").meter
        meters["listen"] = G.run(asm, [G.Instance(tl, nl, knobs=knobs(dens=0))], tag="listen").meter
        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items()))
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
