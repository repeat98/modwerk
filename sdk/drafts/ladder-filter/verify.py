#!/usr/bin/env python3
"""Ladder Filter's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a minute or two)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs
arrive as value << 16 (page 2 in the knob and companion fields of $c-$e). What this cannot see: the composed
image, the real dispatcher, the panel, FX1's tempo word on a unit and the sound on a unit.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product the signed mpy/mac x0,y1 or
     y0,x0 form, and the state inside X:(r7+$00..$42).
  2. Bit for bit the model: the defaults (and an exact passthrough), every MODE on noise and a tone, the dearest
     setting, knob automation over every knob's range and every MODE change, a 5-frame trig split every block,
     a knob word carrying an LFO's fraction bits, the LFO at 120 and 173 BPM and at every RATE, garbage in the
     state block before init, two seeds, and two instances with their own knobs.
  3. Silence in is exact silence out; a burst's tail ends in exact silence at full resonance in every MODE.
  4. The cycle meter, printed for TESTING.md and evidence/performance.json (perf.py measures the rest).
"""
import pathlib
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
STATE_LAST = R.S_END - 1


def knobs(**kw):
    row = list(R.DEFAULTS)
    for name, value in kw.items():
        row[R.KNOBS.index(name.upper())] = value
    return tuple(row)


def rows_over_ranges():
    """Every knob swept over its range, one at a time, every MODE, then a one-block step and back."""
    rows, block = {0: R.DEFAULTS}, 10
    for mode in range(4):
        for slot in range(len(R.KNOBS)):
            for value in (0, 127, 64):
                row = list(knobs(freq=70, res=90, mode=mode))
                row[slot] = min(value, 3 if slot == 6 else 7 if slot == 7 else 127)
                rows[block] = tuple(row)
                block += 6
    rows[block], rows[block + 1], rows[block + 2] = R.DEAREST, R.DEFAULTS, R.DEAREST
    rows[block + 30] = R.DEFAULTS
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("ladder-filter")
    with G.workdir("ladder-filter-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            for path in G.render_fx_audit(asm, plan, renders, R.DEAREST):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1", "y0,x0"))
        gate("1 decodes as written: signed mpy/mac x0,y1 or y0,x0, no rep, no mpysu/macsu", not problems,
             "; ".join(problems[:4]))
        offsets = G.state_offsets(SOURCE.read_text())
        gate(f"1 state inside X:(r7+$00..${STATE_LAST:02x})", not offsets or offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state yet)")

        # 2. bit for bit the model
        n = 16 * 240
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(440, 0.9, n)

        def same(name, inst, tempo=0, **kw):
            extra = ["-tempo", str(tempo)] if tempo else []
            r = G.run(asm, [inst], split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"),
                      extra=extra)
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0,
                            pwords=kw.get("model_pwords"), tempo=tempo)
            gate.same(name, r.outputs[0], want[:2])
            return r

        r = same("2 defaults, stereo noise", G.Instance(nl, nr, knobs=R.DEFAULTS))
        gate("2 the defaults are an exact passthrough", r.outputs[0] == (nl, nr))
        meter_def = r.meter
        meter_dear = same("2 the dearest setting, a loud tone and noise", G.Instance(t, nl, knobs=R.DEAREST)).meter
        meters = {}
        for mode, word in enumerate(R.MODES):
            k = knobs(freq=60, res=100, driv=40, env=90, lfo=50, mode=mode)
            meters[word] = same(f"2 {word}, noise, resonance, drive, ENV and LFO", G.Instance(nl, nr, knobs=k)).meter
            same(f"2 {word}, a full-scale tone at full resonance and drive",
                 G.Instance(t, t, knobs=knobs(freq=50, res=127, driv=127, mode=mode)))
        rows = rows_over_ranges()
        nn = 16 * (max(rows) + 40)
        al, ar = G.noise(nn, 0.7, 3), G.noise(nn, 0.7, 4)
        same("2 knob automation over every knob and MODE", G.Instance(al, ar, rows=rows))
        same("2 a trig split every block", G.Instance(al, ar, rows=rows), split=5)
        word = 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=knobs(freq=64, res=64)),
             pwords=[(0, 0, (64 << 16) | word)], model_pwords={0: word})
        for bpm in (120, 173):
            for rate in range(8):
                same(f"2 the LFO at {bpm} BPM, RATE {R.RATES[rate]}",
                     G.Instance(nl, nr, knobs=knobs(freq=64, res=80, lfo=127, rate=rate)), tempo=bpm)
        same("2 garbage state before init", G.Instance(al, ar, rows=rows), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(al, ar, rows=rows), G.Instance(t, nl, knobs=R.DEAREST)])
        k2 = knobs(freq=40, res=127, mode=2)
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=R.DEAREST), G.Instance(t, t, knobs=k2)]).outputs
        gate.same("2 two instances: the first", a, R.render(nl, nr, {0: R.DEAREST})[:2])
        gate.same("2 two instances: the second", b, R.render(t, t, {0: k2}, fx2=False)[:2])

        # 3. silence
        z = [0] * n
        for k in (R.DEFAULTS, R.DEAREST, (0,) * len(R.KNOBS)):
            (l, r_), = G.run(asm, [G.Instance(z, z, knobs=k)], tag="zero").outputs
            gate(f"3 silence in, silence out at {dict(zip(R.KNOBS, k))}", not any(l + r_))
        m = G.FS * 2
        x = G.burst(4410, m)
        for mode, word in enumerate(R.MODES):
            (l, r_), = G.run(asm, [G.Instance(x, x, knobs=knobs(freq=64, res=127, driv=127, mode=mode))],
                             tag="tail").outputs
            gate(f"3 {word}: a burst's tail ends in silence at full resonance", not any(l[-G.FS // 2:] + r_[-G.FS // 2:]))

        # 4. cost
        print(f"[INFO] cycle meter: {meter_def} a sample at the defaults, {meter_dear} at the dearest setting, "
              f"by MODE {meters}")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
