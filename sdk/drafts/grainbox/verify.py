#!/usr/bin/env python3
"""Grainbox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--type N --var N]

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot). Knobs arrive as value << 16; TYPE is slot 6 and VAR
slot 8 (bits 16-23 of r6+$c and r6+$d); the tempo word, tempo24 << 8, is r6+$13. What this cannot see: the
composed image, the real dispatcher and allocator, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac x0,y1, no rep, no mpysu/macsu), no label is a
     prefix of another (case-blind), the state stays inside X:(r7+$00..$81), and proc returns with every
     modifier register it set to a modulus linear again.
  2. Bit for bit the model: every TYPE and VAR looping at every slice, the defaults at three tempos, TIME 1/4
     and 1/2 through every chunk, every
     knob swept, a tempo change while playing, a 5-frame trig split every block, a knob word carrying an LFO's
     fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (dry).
  3. Silence in is exact silence out; a burst's tail ends in exact silence; after the input stops, every type falls
     silent within 6 s at TAIL 127, and every TYPE and VAR at TIME 1/4 within 4.2 s (the silence watch).
  4. The cycle meter, printed for TESTING.md: every TYPE and VAR, the dearest setting, TAIL's ring-freeze path.
"""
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
STATE_LAST = 0x81


def knobs(base=R.DEFAULTS, **kw):
    row = list(base) + [0] * (12 - len(base))
    names = {"time": 0, "act": 1, "shap": 2, "rpt": 3, "mix": 4, "tail": 5, "type": R.TYPE_SLOT, "tone": 7,
             "var": R.VAR_SLOT, "wide": 9, "rand": 10, "fdbk": 11}
    for name, value in kw.items():
        row[names[name]] = value
    return tuple(row)


def tempo(bpm):
    return (bpm * 24) << 8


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

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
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
                             ("tone", (0, 90)), ("wide", (127, 60)), ("rand", (127, 30)), ("fdbk", (126, 0))):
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
            same(f"2 {tname}: TONE open, WIDE, RAND and FDBK 126 at full, textures then a tail", G.Instance(tl, nl, rows=rows2))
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
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
