#!/usr/bin/env python3
"""Transient's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a minute or two)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs
arrive as value << 16. What this cannot see: the composed image, the real dispatcher, the panel and the sound
on a unit.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product the signed mpy/mac x0,y1
     form, no label a prefix of another, and the state inside X:(r7+$00..$0f).
  2. Bit for bit the model: the defaults, the dearest setting, every knob swept over its range, drum hits at
     three levels, a trig split every block, a knob word carrying an LFO's fraction bits, garbage in the state
     block before init, two instances with their own knobs, and the same output from state filled with two
     seeds.
  3. The defaults are an exact passthrough; MIX 0 is an exact passthrough with every other knob at an end;
     silence in is exact silence out at any setting.
  4. The cycle meter, printed for TESTING.md and evidence/performance.json.
"""
import math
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
STATE_LAST = 0x0f


def rows_over_ranges():
    """Every knob swept over its range, one at a time, then a one-block step to the dearest and back."""
    base = R.DEFAULTS
    rows, block = {0: base}, 10
    for slot in range(5):
        for value in (0, 127, 64 if slot != 2 else 40):
            row = list(base)
            row[slot] = value
            rows[block] = tuple(row)
            block += 10
    rows[block], rows[block + 1], rows[block + 2] = R.DEAREST, base, R.DEAREST
    rows[block + 30] = base
    return rows


def hits(n, amp, every=2205, decay=0.04, hz=150):
    return [round(amp * (G.Q - 1) * math.sin(2 * math.pi * hz * i / G.FS) * math.exp(-((i % every) / G.FS) / decay))
            for i in range(n)]


def main():
    G.require_tools(HERE)
    gate = G.Gates("transient")
    with G.workdir("transient-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            for path in G.render_fx_audit(asm, plan, renders, R.DEAREST):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems,
             "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$0f)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. bit for bit the model
        n = 16 * 400
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(440, 0.9, n)

        def same(name, inst, raw=None, **kw):
            r = G.run(asm, [inst], split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"))
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw)
            gate.same(name, r.outputs[0], want[:2])
            return r

        same("2 defaults, stereo noise", G.Instance(nl, nr, knobs=R.DEFAULTS))
        meter = same("2 dearest, a loud tone and noise", G.Instance(t, nl, knobs=R.DEAREST)).meter
        rows = rows_over_ranges()
        same("2 knob automation", G.Instance(nl, nr, rows=rows))
        long_n = 16 * 1400
        for amp in (0.9, 0.1, 0.004):
            h = hits(long_n, amp)
            same(f"2 drum hits at {amp}, ATCK and SUST at the ends",
                 G.Instance(h, hits(long_n, amp, every=3000), rows={0: (127, 0, 40, 64, 127), 400: (0, 127, 100, 64, 127),
                                                                   900: (127, 127, 0, 20, 90)}))
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        same("2 a trig split every block, drum hits", G.Instance(hits(long_n, 0.5), hits(long_n, 0.3),
                                                                 knobs=R.DEAREST), split=11)
        word = (100 << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits (ATCK)", G.Instance(hits(long_n, 0.5), nr, knobs=R.DEFAULTS),
             pwords=[(0, 0, word)], raw={0: word})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows), G.Instance(t, nl, knobs=R.DEAREST)])
        ka, kb = R.DEFAULTS, R.DEAREST
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=ka), G.Instance(t, t, knobs=kb)]).outputs
        gate.same("2 two instances: the first", a, R.render(nl, nr, {0: ka})[:2])
        gate.same("2 two instances: the second", b, R.render(t, t, {0: kb})[:2])

        # 3. passthroughs and silence
        (l, r), = G.run(asm, [G.Instance(nl, nr, knobs=R.DEFAULTS)], tag="pass").outputs
        gate("3 the defaults are a bit-exact passthrough", l == G.s24(nl) and r == G.s24(nr))
        for knobs in ((0, 0, 0, 0, 0), (127, 127, 127, 127, 0)):
            h = hits(long_n, 0.5)
            (l, r), = G.run(asm, [G.Instance(h, h, knobs=knobs)], tag="dry").outputs
            gate(f"3 MIX 0 is a bit-exact passthrough at {knobs}", l == h and r == h)
        z = [0] * n
        for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 5),
                            ("every knob at 127", (127,) * 5)):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs)], tag="zero").outputs
            gate(f"3 silence in, silence out at {name}", not any(l + r))

        # 4. cost
        print(f"[INFO] cycle meter at the dearest setting: {meter} executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
