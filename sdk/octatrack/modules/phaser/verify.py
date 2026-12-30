#!/usr/bin/env python3
"""Phaser's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; about a minute)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)
    python3 -B verify.py --fx-audit PLAN RENDERS DEP=0 FB=64   (the same with knobs changed by name)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs arrive as
value << 16; STGS is slot 6 (bits 16-23 of r6+$c), SYNC slot 8 (bits 16-23 of r6+$d); the tempo word is r6+$13 on
the first instance (an FX2 state block) and r6+$19 on the second (an FX1 one). What this cannot see: the composed
image, the real dispatcher and track record, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product one of four signed forms, no label a
     prefix of another, and the state named by offset inside X:(r7+$00..$4f). The scratch above it holds nothing
     between calls: gate 2's two seeds and garbage state would show a word read before it is written.
  2. Bit for bit the model: the defaults and the dearest setting, every knob swept over its range at each stage
     count, STGS stepped while playing, FREE and BEAT at several tempos and divisions (a tempo change mid-render
     included), a 5-frame trig split every block, a knob word carrying an LFO's fraction bits, garbage in the state
     block before init, two instances (FX2 and FX1 state blocks, each its own tempo word). The same output with the
     state filled from two seeds.
  3. Silence in is exact silence out at the defaults, the dearest setting and every knob at 0; MIX 0 is the dry
     track bit for bit; a burst's tail settles under 32 LSB (the rounded stages leave a few LSB, never a DC offset).
  4. The cycle meter, printed for TESTING.md and evidence/performance.json.
"""
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _library():
    """sdk/octatrack/tools, from the module folder, its mirror under sdk/octabam/modules or sdk/drafts."""
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base / "sdk/octatrack/tools"
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


sys.path.insert(0, str(_library()))
import dsp_gate as G  # noqa: E402
import reference as R  # noqa: E402

SOURCE = HERE / "engine.asm"
STATE_LAST = 0x4f
STGS, SYNC = 6, 8
TEMPO = 0x13            # the first instance's tempo word (dsp_host's first state block is an FX2 one)


def row(base, **kw):
    out = list(base)
    for name, value in kw.items():
        out[R.KNOBS.index(name.upper())] = value
    return tuple(out)


def rows_over_ranges(stgs, sync=0):
    """Every knob swept over its range at one stage count, one at a time, then a one-block step and back."""
    base = row(R.DEFAULTS, stgs=stgs, sync=sync)
    dear = row(R.DEAREST, stgs=stgs, sync=sync)
    rows, block = {0: base}, 10
    for slot in (0, 1, 2, 3, 4):
        for value in (0, 127, 64):
            r = list(base)
            r[slot] = value
            rows[block] = tuple(r)
            block += 10
    rows[block], rows[block + 1], rows[block + 2] = dear, base, dear
    rows[block + 30] = base
    return rows


def rows_stages():
    """STGS stepped while playing, each held a while, and once changed back after one block."""
    rows, block = {0: row(R.DEFAULTS, fb=110)}, 20
    for stgs in (1, 2, 3, 0, 3, 2, 1, 0):
        rows[block] = row(R.DEFAULTS, fb=110, stgs=stgs)
        block += 40
    rows[block], rows[block + 1] = row(R.DEFAULTS, stgs=3), row(R.DEFAULTS, stgs=0)
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("phaser")
    with G.workdir("phaser-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            knobs = R.DEAREST
            for arg in sys.argv:
                if "=" in arg:
                    name, value = arg.split("=")
                    knobs = row(knobs, **{name.lower(): int(value)})
            for path in G.render_fx_audit(asm, plan, renders, knobs):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1", "y0,x0", "x1,x0", "y1,x1"))
        gate("1 decodes as written: signed products, no rep, no mpysu/macsu", not problems,
             "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$4f)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. bit for bit the model
        n = 16 * 160
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(440, 0.9, n)

        def same(name, inst, raw=None, **kw):
            pw = kw.get("pwords") or []
            r = G.run(asm, [inst], split=kw.get("split"), pwords=pw or None, dirty=kw.get("dirty"))
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw)
            gate.same(name, r.outputs[0], want[:2])
            return r

        def tempo(bpm):
            word = (bpm * 24) << 8
            return {"raw": {TEMPO: word}, "pwords": [(0, TEMPO, word)]}

        meters = {}
        meters["defaults"] = same("2 defaults, stereo noise", G.Instance(nl, nr, knobs=R.DEFAULTS)).meter
        meters["dearest"] = same("2 dearest (12 stages, BEAT), a loud tone and noise",
                                 G.Instance(t, nl, knobs=R.DEAREST), **tempo(120)).meter
        for stgs, count in enumerate(R.STAGES):
            same(f"2 {count} stages: knob automation", G.Instance(nl, nr, rows=rows_over_ranges(stgs)))
            same(f"2 {count} stages: knob automation in BEAT", G.Instance(nl, nr, rows=rows_over_ranges(stgs, 1)),
                 **tempo(133))
        long_n = 16 * 900
        ll, lr = G.noise(long_n, 0.5, 4), G.noise(long_n, 0.5, 5)
        same("2 STGS changed while playing", G.Instance(ll, lr, rows=rows_stages()))
        same("2 STGS changed with a trig split every block", G.Instance(ll, lr, rows=rows_stages()), split=5)
        for bpm in (30, 99, 175, 300):
            beat = {0: row(R.DEFAULTS, sync=1, spd=0)}
            for i in range(8):
                beat[10 * (i + 1)] = row(R.DEFAULTS, sync=1, spd=16 * i + 7)
            same(f"2 BEAT at {bpm} BPM through every division", G.Instance(nl, nr, rows=beat), **tempo(bpm))
        same("2 BEAT with no tempo word reads 120", G.Instance(nl, nr, knobs=row(R.DEFAULTS, sync=1, spd=90)))
        word = (R.DEFAULTS[3] << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits (CENT)", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 3, word)], raw={3: word})
        sword = (2 << 16) | 0x5a00
        same("2 an STGS word with companion bits set", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0xc, sword)], raw={0xc: sword})
        rows = rows_over_ranges(3)
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows_stages()), G.Instance(t, nl, knobs=R.DEAREST)])
        ka, kb = row(R.DEFAULTS, sync=1, spd=80), row(R.DEAREST, stgs=1)
        wa, wb = (150 * 24) << 8, (90 * 24) << 8
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=ka), G.Instance(t, t, knobs=kb)],
                     pwords=[(0, R.FX2_TEMPO, wa), (1, R.FX1_TEMPO, wb)]).outputs
        gate.same("2 two instances: the first (an FX2 state block, its tempo at r6+$13)", a,
                  R.render(nl, nr, {0: ka}, raw={R.FX2_TEMPO: wa})[:2])
        gate.same("2 two instances: the second (an FX1 state block, its tempo at r6+$19)", b,
                  R.render(t, t, {0: kb}, raw={R.FX1_TEMPO: wb}, r7=0x6400)[:2])

        # 3. silence and MIX 0
        z = [0] * n
        for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 9)):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs)], tag="zero").outputs
            gate(f"3 silence in, silence out at {name}", not any(l + r))
        (l, r), = G.run(asm, [G.Instance(nl, nr, knobs=row(R.DEAREST, mix=0))], tag="dry",
                        pwords=[(0, TEMPO, (120 * 24) << 8)]).outputs
        gate("3 MIX 0 is the dry track bit for bit (12 stages, FB 127, BEAT)", (l, r) == (nl, nr))
        x = G.burst(4410, G.FS * 3)
        for name, knobs in (("dearest", R.DEAREST), ("DEP 0, SPD 0 FREE", row(R.DEAREST, dep=0, spd=0, sync=0))):
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=knobs)], tag="tail").outputs
            top = max(abs(v) for v in l[-G.FS // 2:] + r[-G.FS // 2:])
            gate(f"3 a burst's tail settles under 32 LSB (-108 dBFS) at {name}", top < 32, f"(peak {top} LSB)")

        # 4. cost
        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items())
              + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
