#!/usr/bin/env python3
"""SHRED's render gate: shred.asm assembled and run in dsp_host.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)
    python3 -B verify.py --fx-audit PLAN RENDERS --open   (the same at the harshest sound: DIST 127, CUT 127, ENV 0;
                                                       the dearest setting closes the high-cut, CUT 0)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, with the
P table (shred_table.py) at P:0x3000 where the build places it elsewhere. Knobs arrive as value << 16; the
setup page's slots 6-11 share the words r6+$c..$e two to a word. The trig is bit 15 of halfword 30 of the
track's record (r6+$18 on FX1, r6+$12 on FX2). What this cannot see: the composed image, the real dispatcher,
the panel and the sound on a unit. SHRED has no bit-exact model: its laws were measured against the stock EQ and
FILTER on a unit (shred_ref.py, TESTING.md); these gates hold its behaviour instead.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product a signed form (x0,y1, y0,x0,
     x0,x0), no label a prefix of another, and the state inside X:(r7+$00..$3f).
  2. Mono and stable: both outputs equal at the defaults, the dearest setting and with knobs swept, a trig in
     every block, a 5-frame trig split; never a stray write (the guard).
  3. Silence in is exact silence out at the defaults, the dearest setting, every knob at 0 and with trigs; a
     burst's tail ends in exact silence.
  4. Nothing read before it is written: the same output from state filled with two seeds, and from garbage.
  5. Two instances are independent: each renders as it does alone.
  6. The cycle meter, printed for TESTING.md and evidence/performance.json.
"""
import importlib.util
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent


def _library():
    """sdk/octatrack/tools, from the module folder, its mirror under sdk/octabam/modules or sdk/drafts."""
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base / "sdk/octatrack/tools"
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


sys.path.insert(0, str(_library()))
import dsp_gate as G  # noqa: E402

_spec = importlib.util.spec_from_file_location("shred_table", HERE / "shred_table.py")
T = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(T)

SOURCE = HERE / "shred.asm"
STATE_LAST = 0x3f
TABLE_AT = 0x3000
TABLE = [(G.P, TABLE_AT, list(T.TABLE))]
#            FRQ1 FRQ2 FRQ3 ENV DCY HDCR  Q1  Q2  Q3 DIST CUT  -
DEFAULTS = (36, 36, 64, 108, 60, 0, 85, 127, 85, 85, 59, 0)
DEAREST = (36, 36, 64, 127, 127, 127, 127, 127, 127, 127, 0, 0)   # HDCR at its longest, every bell at its widest
AUDIT = (36, 36, 64, 0, 60, 0, 85, 127, 85, 127, 127, 0)     # the harshest sound: DIST 127, the high-cut open, no envelope
TRIG = [(0, 0x18, 0x008000), (0, 0x12, 0x008000)]                 # a trig in every block, FX1 or FX2


def sweep(base):
    """Every knob over its range, one at a time, a block apart, then back."""
    rows, block = {0: base}, 8
    for slot in range(11):
        for value in (0, 127, 64):
            row = list(base)
            row[slot] = value
            rows[block] = tuple(row)
            block += 8
    rows[block] = base
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("shred")
    with G.workdir("shred-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work, replace={"$fab1e0": f"${TABLE_AT:x}"})
        image = asm.image(extra=TABLE)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            knobs = AUDIT if "--open" in sys.argv else DEAREST
            for path in G.render_fx_audit(asm, plan, renders, knobs, image=image):
                print(path.name, flush=True)
            return

        def run(instances, **kw):
            return G.run(asm, instances, image=kw.pop("image", image), **kw)

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1", "y0,x0", "x0,x0"))
        gate("1 decodes as written: signed products, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$3f)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. mono and stable
        n = 16 * 400
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        kick = [round(v) for v in G.tone(55, 0.9, n)]
        meters = {}
        cases = (("defaults, stereo noise", G.Instance(nl, nr, knobs=DEFAULTS), {}),
                 ("dearest, a loud tone, a trig every block", G.Instance(kick, nl, knobs=DEAREST), {"pwords": TRIG}),
                 ("every knob swept, trigs", G.Instance(nl, nr, rows=sweep(DEFAULTS)), {"pwords": TRIG}),
                 ("every knob swept, a 5-frame trig split", G.Instance(nl, nr, rows=sweep(DEAREST)),
                  {"pwords": TRIG, "split": 5}))
        for name, inst, kw in cases:
            r = run([inst], guard=True, **kw)
            left, right = r.outputs[0]
            gate(f"2 {name}: mono, both sides equal", left == right)
            gate(f"2 {name}: sound comes out", any(left))
            gate(f"2 {name}: no stray write", not any(r.stray) and not any(r.clobbers))
            meters[name] = r.meter

        # 3. silence
        z = [0] * n
        for name, knobs in (("defaults", DEFAULTS), ("dearest", DEAREST), ("every knob at 0", (0,) * 12)):
            for trig in (False, True):
                (l, r), = run([G.Instance(z, z, knobs=knobs)], tag="zero", pwords=TRIG if trig else None).outputs
                gate(f"3 silence in, silence out at {name}{', trigs' if trig else ''}", not any(l + r))
        # at the dearest setting the narrowest bells ring through +35 dB of drive for about 2 s (-72 dB at 1.5 s)
        for name, knobs, seconds in (("defaults", DEFAULTS, 2), ("dearest", DEAREST, 4)):
            x = G.burst(4410, G.FS * seconds)
            (l, r), = run([G.Instance(x, x, knobs=knobs)], tag="tail").outputs
            gate(f"3 a burst's tail ends in silence at {name}", not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        # 4. nothing read before it is written
        gate.two_seeds("4 the same output from state filled with two seeds", asm,
                       [G.Instance(nl, nr, rows=sweep(DEFAULTS)), G.Instance(kick, nl, knobs=DEAREST)],
                       extra=TABLE, pwords=TRIG)
        clean = run([G.Instance(nl, nr, rows=sweep(DEFAULTS))], pwords=TRIG).outputs[0]
        dirty = run([G.Instance(nl, nr, rows=sweep(DEFAULTS))], pwords=TRIG, dirty=0x5a5a5a).outputs[0]
        gate.same("4 garbage state before init: the same output", dirty, clean)

        # 5. two instances
        a_alone = run([G.Instance(nl, nr, knobs=DEFAULTS)]).outputs[0]
        b_alone = run([G.Instance(kick, kick, knobs=DEAREST)]).outputs[0]
        a, b = run([G.Instance(nl, nr, knobs=DEFAULTS), G.Instance(kick, kick, knobs=DEAREST)]).outputs
        gate.same("5 two instances: the first as alone", a, a_alone)
        gate.same("5 two instances: the second as alone", b, b_alone)

        # 6. cost
        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items())
              + " executed instructions a sample (the worst block)")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
