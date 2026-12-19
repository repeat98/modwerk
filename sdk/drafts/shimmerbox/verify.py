#!/usr/bin/env python3
"""Shimmerbox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--intv N]

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot; some gates below hand it others). Knobs arrive as
value << 16; INTV is slot 6 (bits 16-23 of r6+$c). What this cannot see: the composed image, the real dispatcher
and allocator, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac x0,y1, no rep, no mpysu/macsu), no label is a prefix of
     another (case-blind), the state stays inside X:(r7+$00..NX-1), proc returns with every modifier register it
     set to a modulus linear again, and the source uses only the instruction forms gen_engine.py names.
  2. Bit for bit the model: the defaults, every INTV, the dearest, every knob at 127 and at 0, every knob swept
     while playing, FRZE on and off while playing, GLIT moved while playing (the grain's fade and swap), the quiet
     state entered and left, trig splits at several positions, a knob word with an LFO's fraction bits, an
     out-of-range INTV word, garbage state before init, state from two seeds, other FX2 bases, and an FX1-sized
     slot (two real FX1 bases), which passes the track dry.
  3. Silence in is exact silence out; a burst's tail ends in exact silence (FRZE off) at the defaults and at the
     dearest; DCY and SHIM at 127 on loud noise stay bounded and decay once the input stops; FRZE holds the tail
     level; no write outside the slot's first $3DFE words (dsp_host -guard).
  4. The cycle meter, printed for TESTING.md.
"""
import math
import pathlib
import re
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
STATE_LAST = R.NX - 1
NAMES = {name.lower(): i for i, name in enumerate(R.KNOBS)}
# The instruction forms the engine may use: each appears in a published effect (Cassettebox, Pitchbox, Scat
# Johnson, Grainbox). Operands are normalised: registers to R/N/M/D, numbers to #.
FORMS = {
    "abs D", "add #,D", "add D,D", "and #,D", "andi #,ccr", "asl #,D,D", "asl D", "asr #,D,D", "asr D", "bcc L",
    "bra L", "bsr L", "clr D", "cmp #,D", "cmp D,D", "div D,D", "do #,L", "do N,L", "eor D,D", "lsr D",
    "mac -D,D,D", "mac D,D,D", "max D,D", "move #,D", "move #,M", "move #,N", "move (R)+N", "move D,D",
    "move D,x:(R)+", "move D,x:(R+#)", "move D,y:(R)", "move D,y:(R)+", "move D,y:(R)+N", "move R,R",
    "move R,x:(R+#)", "move x:#,R", "move x:(R)+,D", "move x:(R)-,D", "move x:(R),D", "move x:(R+#),D",
    "move x:(R+#),N", "move x:(R+#),R", "move y:(R)+,D", "move y:(R)+N,D", "move y:(R),D", "mpy D,D,D", "neg D",
    "nop", "or D,D", "rts", "sub #,D", "sub D,D", "tcc D,D", "tfr D,D", "tst D", "move N,D", "move D,N",
    "move D,R",
}


def form(line):
    """A source instruction's form: registers and numbers abstracted."""
    op, _, rest = line.strip().partition(" ")
    op = op.lower()
    if re.fullmatch(r"b(ne|eq|ge|gt|lt|le|cc|cs|pl|mi)", op):
        op = "bcc"
    if re.fullmatch(r"t(ne|eq|ge|gt|lt|le|pl|mi|cc|cs)", op):
        op = "tcc"
    rest = rest.replace(" ", "").lower()
    rest = re.sub(r"\bm[0-7]\b", "M", rest)
    rest = re.sub(r"\bn[0-7]\b", "N", rest)
    rest = re.sub(r"\br[0-7]\b", "R", rest)
    rest = re.sub(r"\b([ab][012]?|[xy][01])\b", "D", rest)
    rest = re.sub(r"#[<>]?\$?-?[0-9a-f]+|\$[0-9a-f]+|>\$[0-9a-f]+", "#", rest)
    rest = re.sub(r"x:>?#", "x:#", rest)
    rest = re.sub(r">?\bsm[0-9a-z]{2}\b", "L", rest)
    return f"{op} {rest}".strip()


def knobs(base=R.DEFAULTS, **kw):
    row = list(base) + [0] * (12 - len(base))
    for name, value in kw.items():
        row[NAMES[name]] = value
    return tuple(row)


def db(v):
    return 20 * math.log10(max(v, 1) / R.Q)


def rms(x):
    return math.sqrt(sum(v * v for v in x) / max(1, len(x)))


def sweep_rows(start=60):
    """From the defaults, each knob in turn to both ends and back, 40 blocks apart (INTV through every word)."""
    rows, block = {0: R.DEFAULTS}, start
    for name in R.KNOBS:
        k = NAMES[name.lower()]
        values = tuple(range(8)) + (R.DEFAULTS[k],) if name == "INTV" else (127, 0, R.DEFAULTS[k])
        for v in values:
            rows[block] = knobs(rows[max(rows)], **{name.lower(): v})
            block += 40
    return rows, block


class Watch(R.Model):
    """The model, noting the calls at which it goes quiet or wakes."""

    def __init__(self):
        super().__init__()
        self.calls, self.changes = 0, []

    def call(self, frames, p):
        was = self.x[R.X["QUIET"]]
        out = super().call(frames, p)
        if self.x[R.X["QUIET"]] != was:
            self.changes.append(self.calls)
        self.calls += 1
        return out


def main():
    G.require_tools(HERE)
    gate = G.Gates("shimmerbox")
    with G.workdir("shimmerbox-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            iv = int(sys.argv[sys.argv.index("--intv") + 1]) if "--intv" in sys.argv else R.DEAREST[R.INTV_SLOT]
            for path in G.render_fx_audit(asm, plan, renders, knobs(R.DEAREST, intv=iv)):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        text = SOURCE.read_text()
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", text, re.M)]
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)] + [l for l in set(labels) if labels.count(l) > 1]
        gate("1 no label is a prefix of another, case-blind (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        bent = sorted(set(re.findall(r"move\s+#>?\$(?!ffffff)[0-9a-fA-F]+,(m[0-7])", text)))
        tail = text[text.index("\nsmzz:"):]
        tail = tail[:tail.index("rts")]
        unreset = [m for m in bent if not re.search(r"move\s+#>?\$ffffff," + m + r"\b", tail)]
        gate("1 proc leaves every modifier register it bends linear again (" + ", ".join(bent) + ")", bool(bent) and not unreset, str(unreset))
        code = [l for l in text.splitlines() if l.startswith(" ") and l.strip() and not l.strip().startswith(";")]
        odd = sorted({form(l) for l in code} - FORMS)
        gate("1 only the instruction forms published effects use (no rep, brk, (Rn+Nn) or register-count do)", not odd, str(odd))
        offsets = G.state_offsets(text)
        gate(f"1 state inside X:(r7+$00..${STATE_LAST:02x})", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})")
        ring = re.findall(r"move\s+#>\$([0-9a-f]+),m([15])", text)
        ring = [(v, m) for v, m in ring if v != "ffffff"]
        gate("1 the ring's modulus is $3dfd (15,870 words: it stops at +$3DFD)", ring and all(int(v, 16) == 0x3dfd for v, _ in ring), str(ring))

        # 2. bit for bit the model
        n = 16 * 1200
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
        meters["defaults"] = same("2 the defaults, stereo noise", G.Instance(nl, nr, knobs=R.DEFAULTS)).meter
        for iv, word in enumerate(R.INTV_NAMES):
            same(f"2 INTV {word}, a tone and noise, SHIM 100", G.Instance(tl, nl, knobs=knobs(intv=iv, shim=100)))
        meters["dearest"] = same("2 the dearest", G.Instance(tl, nr, knobs=R.DEAREST)).meter
        meters["every knob at 127"] = same("2 every knob at 127 (FRZE on from the start)", G.Instance(nl, nr, knobs=(127,) * 12)).meter
        same("2 every knob at 0", G.Instance(nl, nr, knobs=(0,) * 12))
        rows, end = sweep_rows()
        long_n = 16 * (end + 200)
        ll, lr = G.noise(long_n, 0.5, 5), G.noise(long_n, 0.5, 6)
        meters["every knob swept"] = same("2 every knob swept while playing", G.Instance(ll, lr, rows=rows)).meter
        frz = {0: R.DEFAULTS, 200: knobs(frze=64), 500: knobs(frze=63), 700: knobs(frze=127, shim=127),
               760: knobs(frze=0, shim=127), 900: knobs(frze=100, dcy=0, tone=0), 1100: R.DEFAULTS}
        same("2 FRZE on and off while playing (64 holds, 63 does not)", G.Instance(nl, nr, rows=frz))
        glit = {0: R.DEFAULTS, 150: knobs(glit=127), 160: knobs(glit=60), 400: knobs(glit=0), 401: knobs(glit=1),
                402: knobs(glit=2), 700: knobs(glit=127, intv=7)}
        same("2 GLIT moved while playing: the grain's fade and swap", G.Instance(tl, nr, rows=glit))
        q_n = 16 * 14000
        burst = [v if i < 16 * 300 or 16 * 6000 <= i < 16 * 6300 else 0 for i, v in enumerate(G.noise(q_n, 0.5, 7))]
        same("2 the quiet state: a burst, its tail to silence (quiet), a second burst brings it back",
             G.Instance(burst, burst, knobs=knobs(dcy=20, shim=0)))
        mq = Watch()
        R.render(burst, burst, {0: knobs(dcy=20, shim=0)}, model=mq)
        gate(f"2 (the model went quiet, woke and went quiet again: changes at blocks {mq.changes})",
             len(mq.changes) == 3 and mq.changes[0] < 6000 <= mq.changes[1] < mq.changes[2])
        rows_s = {0: R.DEFAULTS, 300: R.DEAREST, 600: knobs(size=0, pdly=127), 900: R.DEFAULTS}
        for split in (1, 5, 8, 15):
            same(f"2 a trig split at frame {split} every block, knobs moving", G.Instance(nl, nr, rows=rows_s), split=split)
        word = (100 << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS), pwords=[(0, 0, word)], raw={0: word})
        iw = (0x7f << 16) | (40 << 8)
        same("2 an INTV word of 127 (out of range) plays the last word, +-OCT", G.Instance(tl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0xc, iw)], raw={0xc: iw})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows_s), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows_s)])
        for fx2 in (0x8000, 0xc000):
            same(f"2 an FX2 slot at ${fx2:04x}", G.Instance(nl, nr, rows=rows_s),
                 image=asm.image(x={G.ALLOC_AT: fx2}, name=f"fx2-{fx2:x}"), base=fx2)
        for fx1 in (0x1c00, 0x3400):
            r = same(f"2 an FX1-sized slot at ${fx1:04x}", G.Instance(nl, nr, rows=rows_s),
                     image=asm.image(x={G.ALLOC_AT: fx1}, name=f"fx1-{fx1:x}"), base=fx1)
            gate(f"2 (it passes the track dry: the output is the input, word for word)", r.outputs[0] == (nl, nr))
        first = G.run(asm, [G.Instance(nl, nr, knobs=R.DEAREST)], tag="clear").outputs[0]
        gate(f"2 the first {R.NCH} calls clear the ring and pass the track dry",
             first[0][:16 * R.NCH] == nl[:16 * R.NCH] and first[1][:16 * R.NCH] == nr[:16 * R.NCH])

        # 3. silence, tails, bounds
        z = [0] * n
        for name, row in (("the defaults", R.DEFAULTS), ("the dearest", R.DEAREST), ("every knob at 127", (127,) * 12),
                          ("every knob at 0", (0,) * 12)):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=row)], tag="zero").outputs
            gate(f"3 silence in, silence out at {name}", not any(l + r))
        for name, row, secs in (("the defaults", R.DEFAULTS, 14), ("DCY 40", knobs(dcy=40), 8),
                                ("the dearest (DCY, SHIM and TONE at 127, +-OCT)", R.DEAREST, 20)):
            x = G.burst(G.FS // 2, G.FS * secs)
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=row)], tag="tail", timeout=3000).outputs
            last = max([i for i in range(len(l)) if l[i] or r[i]] or [0]) / G.FS
            gate(f"3 a burst's tail ends in exact silence at {name} (last word at {last:.1f} s of {secs})",
                 not any(l[-G.FS:] + r[-G.FS:]))
        secs = 20
        x = [v if i < G.FS * 6 else 0 for i, v in enumerate(G.noise(G.FS * secs, 0.95, 8))]
        for iv, word in enumerate(R.INTV_NAMES):
            row = knobs(R.DEAREST, intv=iv, low=0, mix=127)
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=row)], tag="bound", timeout=3000).outputs
            on = max(rms(l[G.FS * 4:G.FS * 6]), rms(r[G.FS * 4:G.FS * 6]))
            later = max(rms(l[G.FS * 14:G.FS * 16]), rms(r[G.FS * 14:G.FS * 16]))
            gate(f"3 DCY, SHIM, TONE 127, LOW 0, {word}, loud noise for 6 s: bounded, then decays "
                 f"({db(on):.1f} dBFS playing, {db(later):.1f} dBFS 8 s after)", later < on / 4)
        x = [v if i < G.FS else 0 for i, v in enumerate(G.noise(G.FS * 16, 0.9, 9))]
        held = {0: knobs(R.DEAREST, mix=127), (G.FS * 3 // 2) // 16: knobs(R.DEAREST, mix=127, frze=127)}
        (l, r), = G.run(asm, [G.Instance(x, x, rows=held)], tag="frze").outputs
        a, b = rms(l[G.FS * 3:G.FS * 4]), rms(l[G.FS * 15:G.FS * 16])
        gate(f"3 FRZE holds the tail: {db(a):.1f} dBFS at 3 s, {db(b):.1f} dBFS at 15 s (within 1 dB), never clipping",
             abs(db(a) - db(b)) < 1 and max(map(abs, l + r)) < 0x7fffff)
        x = G.noise(G.FS * 4, 0.95, 10)
        rg = G.run(asm, [G.Instance(x, x, rows=sweep_rows(8)[0])], guard="0x3dfe", check=False, tag="guard")
        gate("3 no write outside the instance's state and the slot's first $3DFE words (-guard 0x3dfe, knobs moving)",
             rg.returncode == 0 and not sum(rg.clobbers) and not sum(rg.stray),
             f"exit {rg.returncode}, clobbers {rg.clobbers}, stray {rg.stray}")

        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items()))
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
