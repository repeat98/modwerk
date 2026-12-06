#!/usr/bin/env python3
"""Pitchbox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--mode N]

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot). Knobs arrive as value << 16; MODE is slot 6 (bits
16-23 of r6+$c). What this cannot see: the composed image, the real dispatcher and allocator, the panel and the
sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac x0,y1, no rep, no mpysu/macsu), no label is a prefix
     of another, the state stays inside X:(r7+$00..$5f).
  2. Bit for bit the model: each mode at the defaults and the dearest setting, every knob swept in each mode,
     PTCH and INTV through every semitone, MODE changed while playing (with and without trig splits), FDBK high
     with GLID moving, a knob word with an LFO's fraction bits, a MODE word with companion bits, a saved MODE 3 (the drafts' ARP)
     playing exactly SMTH, garbage state
     before init, two seeds, two instances started in the same frame on their own garbage-filled buffers (the
     first calls clear each ring a chunk a call, the frames passing dry), and an FX1-sized slot (dry). Not a
     re-init in the middle of play: dsp_host calls init once (the unit's step 7 switches Parts).
  3. Silence in is exact silence out; a burst's tail ends in exact silence, FDBK at full included.
  4. The cycle meter, printed for TESTING.md.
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
STATE_LAST = 0x5f
STEPPED = {0: (0, 24, 12), 2: (0, 24, 19)}


def with_mode(knobs, mode):
    row = list(knobs)
    row[R.MODE_SLOT] = mode
    return tuple(row)


def rows_over_ranges(mode):
    base = with_mode(R.DEFAULTS, mode)
    rows, block = {0: base}, 10
    for slot in (0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11):
        for value in STEPPED.get(slot, (0, 127, 64)):
            row = list(base)
            row[slot] = value
            rows[block] = tuple(row)
            block += 10
    rows[block] = with_mode(R.DEAREST, mode)
    rows[block + 20] = base
    return rows


def rows_semitones():
    rows, block = {}, 0
    for i in range(25):
        rows[block] = tuple(i if s == 0 else (24 - i if s == 2 else v) for s, v in enumerate(R.DEFAULTS[:3] + (127,) + R.DEFAULTS[4:]))
        block += 12
    return rows


def rows_mode_changes():
    rows, block = {0: with_mode(R.DEFAULTS, 0)}, 20
    for mode in (1, 2, 3, 0, 3, 2, 1, 0):
        rows[block] = with_mode(R.DEFAULTS, mode)
        block += 150
    rows[block] = with_mode(R.DEFAULTS, 2)
    rows[block + 2] = with_mode(R.DEFAULTS, 0)
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("pitchbox")
    with G.workdir("pitchbox-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            mode = int(sys.argv[sys.argv.index("--mode") + 1]) if "--mode" in sys.argv else 0
            for path in G.render_fx_audit(asm, plan, renders, with_mode(R.DEAREST, mode)):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.lower().startswith(a.lower())]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$5f)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. bit for bit the model
        n = 16 * 400
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(220, 0.9, n)

        def same(name, inst, raw=None, live=True, base=None, **kw):
            r = G.run(asm, [inst], **kw)
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw, live=live)
            gate.same(name, r.outputs[0], want[:2])
            return r

        meters = {}
        for mode, word in enumerate(R.MODE_NAMES):
            same(f"2 {word} defaults, stereo noise", G.Instance(nl, nr, knobs=with_mode(R.DEFAULTS, mode)))
            meters[word] = same(f"2 {word} dearest, a loud tone and noise", G.Instance(t, nl, knobs=with_mode(R.DEAREST, mode))).meter
            same(f"2 {word} every knob swept", G.Instance(nl, nr, rows=rows_over_ranges(mode)))
        same("2 PTCH and INTV through every semitone, VOC2 full", G.Instance(t, nr, rows=rows_semitones()))
        long_n = 16 * 1100
        ll, lr = G.noise(long_n, 0.5, 4), G.noise(long_n, 0.5, 5)
        same("2 MODE changed while playing: the fade and the swap", G.Instance(ll, lr, rows=rows_mode_changes()))
        same("2 MODE changed with a trig split every block", G.Instance(ll, lr, rows=rows_mode_changes()), split=5)
        fb = {0: tuple(127 if s == 4 else (100 if s == 9 else v) for s, v in enumerate(R.DEFAULTS)),
              200: tuple(127 if s == 4 else (100 if s == 9 else (0 if s == 0 else v)) for s, v in enumerate(R.DEFAULTS))}
        same("2 FDBK full with GLID sweeping PTCH an octave down", G.Instance(t, t, rows=fb))
        rows = rows_over_ranges(0)
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        # A MODE word of 3 (the drafts' ARP, removed) plays SMTH, whatever the tempo and trig words say.
        saved = with_mode(R.DEAREST, 3)
        words = {0x13: 0xb40 << 8, 0x12: 0x8003}
        r3 = same("2 a saved MODE 3 (the drafts' ARP), a trig and a tempo word", G.Instance(t, nl, knobs=saved),
                  pwords=[(0, k, v) for k, v in words.items()], raw=words)
        r0 = G.run(asm, [G.Instance(t, nl, knobs=with_mode(R.DEAREST, 0))])
        gate("2 a saved MODE 3 plays exactly SMTH", r3.outputs[0] == r0.outputs[0])
        dly = tuple(127 if s in (3, 11) else (12 if s in (0, 2) else (127 if s == 5 else v)) for s, v in enumerate(R.DEFAULTS))
        same("2 DLY2 full: voice 2 100 ms late, then swept back to 0 (glided)", G.Instance(t, nl, rows={0: dly, 300: R.DEFAULTS}))
        word = (R.DEFAULTS[1] << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS), pwords=[(0, 1, word)], raw={1: word})
        mword = (1 << 16) | 0x5a00
        same("2 a MODE word with companion bits set", G.Instance(nl, nr, knobs=R.DEFAULTS), pwords=[(0, 0xc, mword)], raw={0xc: mword})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a)
        # Two instances starting in the same frame, as a Part switch starts them, each on its own FX2 buffer (Y:$4000
        # and Y:$8000) full of garbage: the first calls clear each ring a chunk a call, then each plays its own model.
        own = asm.image(x={G.ALLOC_AT: 0x4000, G.ALLOC_AT + 2: 0x8000}, name="two")
        pair = [G.Instance(nl, nr, knobs=with_mode(R.DEAREST, 2)), G.Instance(t, nl, knobs=with_mode(R.DEFAULTS, 1))]
        r2 = G.run(asm, pair, image=own, dirty=0x3c3c3c, tag="pair")
        for k, inst in enumerate(pair):
            gate.same(f"2 two instances started in the same frame, own garbage-filled buffers: instance {k + 1}",
                      r2.outputs[k], R.render(inst.left, inst.right, {0: inst.knobs})[:2])
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows_mode_changes()), G.Instance(t, nl, knobs=with_mode(R.DEAREST, 2))])
        # Two instances are not compared: dsp_host hands every instance the same allocator, so two would share one
        # ring; on a unit each FX2 slot has its own buffer (the unit's procedure runs several at once).
        same("2 an FX1-sized slot passes the track dry", G.Instance(nl, nr, knobs=R.DEFAULTS), live=False,
             image=asm.image(x={G.ALLOC_AT: 0x2000}, name="fx1"), base=0x2000)

        # 3. silence
        z = [0] * n
        for mode, word in enumerate(R.MODE_NAMES):
            for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 12)):
                (l, r), = G.run(asm, [G.Instance(z, z, knobs=with_mode(knobs, mode))], tag="zero").outputs
                gate(f"3 {word}: silence in, silence out at {name}", not any(l + r))
            x = G.burst(4410, G.FS * 10)
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=with_mode(R.DEAREST, mode))], tag="tail").outputs
            gate(f"3 {word}: a burst's tail ends in exact silence (FDBK full, DLY2 full: a spiral of up to 8 s)",
                 not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        # 4. cost
        print("[INFO] cycle meter at the dearest setting: "
              + ", ".join(f"{k} {v}" for k, v in meters.items()) + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
