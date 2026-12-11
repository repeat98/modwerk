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
     of another, the state stays inside X:(r7+$00..$71).
  2. Bit for bit the model: each mode at the defaults and the dearest setting, every knob swept in each mode,
     PTCH and INTV through every semitone, MODE changed while playing (with and without trig splits), FDBK high
     with JUMP set (no trigs), a knob word with an LFO's fraction bits, a MODE word with companion bits, a saved MODE 3 (the drafts' ARP)
     playing exactly SMTH, garbage state
     before init, two seeds, two instances started in the same frame on their own garbage-filled buffers (the
     first calls clear each ring a chunk a call, the frames passing dry), and an FX1-sized slot (dry). Not a
     re-init in the middle of play: dsp_host calls init once (the unit's step 7 switches Parts).
     The windows per pitch: PTCH and INTV moving across every window boundary in each mode (and split), unison.
     JUMP: the trig bit held in every frame at sample 0, 1, 7 and 13 (split there) in each zone (one rising edge:
     one jump); the sample bits without bit 15 (no trig); and single trigs on a test build that reads the trig from
     VOC2's bit 22 so the rows can place them (dsp_host's trig word is the same every frame): every zone, the chance
     low and full, trigs closer than the minimum interval, 16-frame calls unsplit and split 5, 8-frame calls unsplit
     and split 3, and with a = 0 at every entry. MIX swept over the knob, and with an LFO's
     fraction bits. The freeze: FDBK into 127 and out with VOC2, DLY2 and TONE, a MODE change while frozen (split too).
  3. Silence in is exact silence out; a burst's tail ends in exact silence at FDBK 126 (127 freezes) and DLY2
     full, and after a freeze once FDBK comes down.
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
STATE_LAST = 0x71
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


def knob(**kw):
    row = list(R.DEFAULTS)
    for k, v in kw.items():
        row[R.KNOBS.index(k.upper())] = v
    return tuple(row)


def rows_windows(mode):
    """PTCH and INTV through values on both sides of every window boundary (-7, -6, -1, 0, +1, +2, +6, +7, +12)."""
    seq = (5, 6, 11, 12, 13, 14, 18, 19, 24, 0, 19, 12)
    return {b: knob(mode=mode, ptch=seq[(b // 40) % len(seq)], intv=seq[(b // 55 + 3) % len(seq)], voc2=127, mix=127, jump=40,
                    fine=64 + (b // 13) % 9 - 4) for b in range(0, 16 * 25 * 4, 10)}


def rows_jumps(blocks=1100, scale=1):
    """Single trigs (VOC2 64 for one block of `scale` blocks a 16-frame one) at JUMP across its zones (the chance low and
    full, 0 between) and PTCH moving, a trig every 37 blocks and now and then two 9 apart (closer than the minimum
    interval: the second dropped); the model's trig words."""
    rows, raws = {}, {}
    for b in range(0, blocks):
        u = b // scale
        jump = (127, 42, 1, 85, 43, 100, 0, 64)[(u // 140) % 8]
        trig = u % 37 == 5 or u % 111 == 14
        rows[b] = knob(jump=jump, voc2=64 if trig else 30, mix=127, ptch=(12, 19, 7, 24, 0)[(u // 260) % 5], intv=19)
        if trig:
            raws[b] = {0x12: R.TRIG}
    return rows, raws


def rows_musical(seconds=12, every=0.5, ptch=21):
    """8-frame blocks: a trig (VOC2 64 for one block) every `every` seconds for `seconds`, PTCH +9, JUMP 42 (octaves)
    for the first third, 85 (fifths and octaves) and then 127 (pentatonic): repeated trigs at a musical spacing."""
    blocks = int(seconds * R.FS) // 8
    step = int(every * R.FS) // 8
    rows, raws = {}, {}
    for b in range(blocks):
        third = 3 * b // blocks
        trig = b % step == 40
        rows[b] = knob(jump=(42, 85, 127)[third], ptch=ptch, voc2=64 if trig else 30, mix=127)
        if trig:
            raws[b] = {0x12: R.TRIG}
    return rows, raws


def rows_unit(trigs=22, every=2.527, ptch=24):
    """The unit's check: a trig (VOC2 64 for one 8-frame block) every 2.527 s, PTCH +12, JUMP 42, MIX 127."""
    step = int(every * R.FS) // 8
    blocks = step * trigs + 200
    rows, raws = {}, {}
    for b in range(blocks):
        trig = b % step == 100
        rows[b] = knob(jump=42, ptch=ptch, voc2=64 if trig else 30, mix=127)
        if trig:
            raws[b] = {0x12: R.TRIG}
    return rows, raws


def notes_taken(render, *args, **kw):
    """Runs render with a spy on the model's full calls: voice 1's target in semitones after every trig taken."""
    import math
    real, notes = R.Model.call, []

    def call(self, frames, p, first=False, ends=None):
        out = real(self, frames, p, first, ends)
        if self.x[0x34] and self.x[0x3c] == R.MINI:
            notes.append(round(12 * math.log2(1 - 4 * R.s24(self.x[0x4b]) / R.Q), 1))
        return out
    R.Model.call = call
    try:
        return render(*args, **kw), notes
    finally:
        R.Model.call = real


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
        same("2 FDBK full with JUMP 100 (no trigs) and PTCH an octave down", G.Instance(t, t, rows=fb))
        rows = rows_over_ranges(0)
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        # A MODE word of 3 (the drafts' ARP, removed) plays SMTH, whatever the tempo and trig words say (the trig
        # jumps both: JUMP is 127 at the dearest setting).
        saved = with_mode(R.DEAREST, 3)
        words = {0x13: 0xb40 << 8, 0x12: 0x8003}
        pw = [(0, k, v) for k, v in words.items()]
        r3 = same("2 a saved MODE 3 (the drafts' ARP), a trig and a tempo word", G.Instance(t, nl, knobs=saved), pwords=pw, raw=words)
        r0 = G.run(asm, [G.Instance(t, nl, knobs=with_mode(R.DEAREST, 0))], pwords=pw)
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

        # 2. 0.2: the windows per pitch, JUMP, MIX's crossfade, the freeze
        for mode, word in enumerate(R.MODE_NAMES):
            mv = rows_windows(mode)
            same(f"2 {word}: PTCH and INTV across every window boundary, JUMP 40", G.Instance(t, nr, rows=mv))
            same(f"2 {word}: the same with a trig split every block", G.Instance(nl, t, rows=mv), split=7)
        same("2 unison in both voices (the phase barely moves)", G.Instance(t, nl, knobs=knob(ptch=12, intv=12, voc2=127, mix=127)))
        for at, jump in ((0, 42), (1, 85), (7, 127), (13, 20)):
            tw = {0x12: R.TRIG | at}
            same(f"2 the trig bit held in every frame at sample {at} (split there), JUMP {jump}: one rising edge, one jump",
                 G.Instance(t, nl, knobs=knob(jump=jump, voc2=127, mix=127, ptch=10)), split=at or None,
                 pwords=[(0, 0x12, tw[0x12])], raw=tw)
        nt = {0x12: 0x7f05}
        same("2 the trig word's sample bits without bit 15: no jump", G.Instance(t, nl, knobs=knob(jump=127, mix=127)),
             pwords=[(0, 0x12, nt[0x12])], raw=nt)
        # single trigs: a test build reads the trig from VOC2's bit 22 (VOC2 64 and up), so the rows place them
        tsub = {"move    x:(r6+$12),a": "move    x:(r6+$3),a", f"and     #>${R.TRIG:06x},a": "and     #>$400000,a"}
        trig_asm = G.assemble(SOURCE, work, replace=tsub, name="t")
        rows, raws = rows_jumps()
        for split in (None, 5):
            inst = G.Instance(t, nl, rows=rows)
            r = G.run(trig_asm, [inst], split=split, tag="trig")
            gate.same(f"2 JUMP's single trigs in every zone, some too close (test build: the trig from VOC2's bit 22){', split 5' if split else ''}",
                      r.outputs[0], R.render(inst.left, inst.right, rows, split=split or 0, raws=raws)[:2])
        # the same on the unit's 8-frame calls, unsplit and split 3, and with a = 0 at every entry
        trig_a0 = G.assemble(SOURCE, work, replace={**tsub, "proc:\n": "proc:\n        clr     a\n"}, name="ta0")
        rows8, raws8 = rows_jumps(2200, 2)
        for build, which in ((trig_asm, ""), (trig_a0, ", a = 0")):
            for split in (None, 3):
                inst = G.Instance(t, nl, rows=rows8)
                r = G.run(build, [inst], frames=8, split=split, image=build.image(x={0x20d: 8}, name="f8"), tag="trig8")
                gate.same(f"2 JUMP's single trigs on 8-frame calls{f', split {split}' if split else ''}{which} (test build)", r.outputs[0],
                          R.render(inst.left, inst.right, rows8, frames=8, split=split or 0, raws=raws8)[:2])
        mixes = {b: knob(mix=min(127, b // 2) if b < 260 else max(0, 127 - (b - 260)), ptch=19) for b in range(0, 520, 4)}
        same("2 MIX swept 0-127 and back (the crossfade)", G.Instance(t, nl, rows=mixes))
        mword = (100 << 16) | 0xc300
        same("2 MIX with an LFO's fraction bits", G.Instance(nl, nr, knobs=knob(mix=100)), pwords=[(0, 5, mword)], raw={5: mword})
        fz = {0: knob(fdbk=100, mix=110, voc2=127, dly2=90, tone=60, ptch=17), 80: knob(fdbk=127, mix=110, voc2=127, dly2=90, tone=60, ptch=17),
              300: knob(fdbk=127, mix=110, voc2=127, dly2=20, tone=60, ptch=17, mode=1),
              600: knob(fdbk=127, mix=110, voc2=40, tone=127, ptch=7, mode=1), 800: knob(fdbk=50, mix=110, mode=1)}
        same("2 the freeze: FDBK into 127 and out, VOC2, DLY2, TONE, a MODE change while frozen", G.Instance(ll, lr, rows=fz))
        same("2 the same with a trig split every block", G.Instance(ll, lr, rows=fz), split=11)
        # The unit, 9 December 2026 (6a28f3c6): the engine took the dispatcher's a register as "this call ends the
        # frame"; on the unit's FX2 calls it is not that flag, so every call after the first held the runs and the
        # targets, and MIX and PTCH never moved (the track passed as it was at the first call). Test builds load a
        # with 0 and with garbage at every entry: the knobs must still move, the output the model's, split or not.
        moving = {0: knob(mix=0), 120: knob(mix=127), 240: knob(mix=127, ptch=0), 360: knob(mix=64, ptch=19, jump=30)}
        for word, load in (("0", "clr     a"), ("garbage", "move    #>$5a5a5a,a")):
            a_asm = G.assemble(SOURCE, work, replace={"proc:\n": f"proc:\n        {load}\n"}, name=f"a{word}")
            for split in (None, 6):
                inst = G.Instance(t, nl, rows=moving)
                r = G.run(a_asm, [inst], split=split, tag=f"a{word}")
                gate.same(f"2 a = {word} at every call (test build), MIX and PTCH moving{', split 6' if split else ''}: "
                          "the knobs still reach the sound", r.outputs[0],
                          R.render(inst.left, inst.right, moving, split=split or 0)[:2])
        # The unit, 10 December 2026 (pb7, 6910f43e, T1 FX2, a trig every 2.5 s, PTCH +9, JUMP 42): the recorded
        # pitch stayed an octave up across four trigs. Repeated trigs at a musical spacing (every 0.5 s for 12 s) on
        # 8-frame calls, split 3 and with a = 0: the output the model's, and voice 1's note changing from trig to trig
        # (+24 is mirrored to -15 from PTCH +9 now, not folded onto +12's +21).
        rowsm, rawsm = rows_musical()
        mn = 8 * len(rowsm)
        tm, nm = G.tone(220, 0.9, mn), G.noise(mn, 0.5, 6)
        for build, which in ((trig_asm, ""), (trig_a0, ", a = 0")):
            inst = G.Instance(tm, nm, rows=rowsm)
            r = G.run(build, [inst], frames=8, split=3, image=build.image(x={0x20d: 8}, name="f8"), tag="mus")
            want, notes = notes_taken(R.render, inst.left, inst.right, rowsm, frames=8, split=3, raws=rawsm)
            gate.same(f"2 JUMP: a trig every 0.5 s for 12 s, PTCH +9, JUMP 42, 85, 127, 8-frame calls split 3{which} (test build)",
                      r.outputs[0], want[:2])
        moves = sum(a != b for a, b in zip(notes, notes[1:]))
        gate("2 JUMP at a musical spacing: every trig taken (24), voice 1's note changing on most of them, octaves from "
             "PTCH +9 giving +21, -3 and -15", len(notes) == 24 and moves >= 14 and {21.0, -3.0, -15.0} <= set(notes[:8]),
             str(notes))

        # The unit, 10 December 2026 (pb8, c0195352, PTCH +12, JUMP 42, a trig every 2.527 s): +24 three times, -12, then
        # 0 for five trigs, exactly the draws of the old seed 0x9e3779 (test_reference.py). 23 trigs at that spacing
        # (56 s) from a fresh instance whose state and buffer are garbage (init, then the ring cleared a chunk a call),
        # 8-frame calls split 3 and a = 0 at every entry: the output the model's, every trig taken, and the new seed's
        # notes never the same more than twice in a row.
        rowsu, rawsu = rows_unit()
        un = 8 * len(rowsu)
        inst = G.Instance(G.tone(220, 0.9, un), G.noise(un, 0.5, 7), rows=rowsu)
        r = G.run(trig_a0, [inst], frames=8, split=3, image=trig_a0.image(x={0x20d: 8}, name="f8"), dirty=0x5a5a5a, tag="unit")
        want, notes = notes_taken(R.render, inst.left, inst.right, rowsu, frames=8, split=3, raws=rawsu)
        gate.same("2 JUMP 42 from PTCH +12, a trig every 2.527 s for 23 trigs, garbage state and buffer, 8-frame calls split 3, "
                  "a = 0 (test build)", r.outputs[0], want[:2])
        run = max(len(list(g)) for _k, g in __import__("itertools").groupby(notes))
        gate(f"2 the unit's spacing: all {len(rawsu)} trigs taken, +24, 0 and -12 all played, no note more than twice in a row",
             len(notes) == len(rawsu) and {24.0, 0.0, -12.0} <= set(notes) and run <= 2, str(notes))

        # The unit again, 10 December 2026 (bcab56a8, which took a call ending at r0 + 2 n7 = 32 as the frame's full call):
        # its calls are mostly 8 frames, with splits, so no call was full after the first and the knobs never reached the
        # sound. 8-frame calls from the very first, unsplit and split at 3 and 5, and 16-frame calls split at 1 and 15,
        # with MIX and PTCH moving, and with a = 0 at every entry: the output the model's.
        a0_asm = G.assemble(SOURCE, work, replace={"proc:\n": "proc:\n        clr     a\n"}, name="a0f")
        for frames, split in ((8, None), (8, 3), (8, 5), (16, 1), (16, 15)):
            rows8 = {b * 16 // frames: v for b, v in moving.items()}
            for which, build in (("", asm), (", a = 0", a0_asm)):
                inst = G.Instance(t, nl, rows=rows8)
                img = build.image(x={0x20d: frames}, name=f"f{frames}") if frames != 16 else None   # x:$20d, the call's count
                r = G.run(build, [inst], frames=frames, split=split, image=img, tag=f"f{frames}")
                gate.same(f"2 {frames}-frame calls{f', split {split}' if split else ''}{which}, MIX and PTCH moving: the knobs reach "
                          "the sound", r.outputs[0], R.render(inst.left, inst.right, rows8, frames=frames, split=split or 0)[:2])

        # 3. silence
        z = [0] * n
        for mode, word in enumerate(R.MODE_NAMES):
            for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 12)):
                (l, r), = G.run(asm, [G.Instance(z, z, knobs=with_mode(knobs, mode))], tag="zero").outputs
                gate(f"3 {word}: silence in, silence out at {name}", not any(l + r))
            x = G.burst(4410, G.FS * 10)
            loud = with_mode(R.DEAREST, mode)
            loud = loud[:4] + (126,) + loud[5:]
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=loud)], tag="tail").outputs
            gate(f"3 {word}: a burst's tail ends in exact silence (FDBK 126, DLY2 full: a spiral of up to 8 s)",
                 not any(l[-G.FS // 2:] + r[-G.FS // 2:]))
        x = G.burst(4410, G.FS * 14)
        held = {0: with_mode(R.DEAREST, 0), 5512: with_mode(R.DEAREST, 0)[:4] + (60,) + R.DEAREST[5:]}
        (l, r), = G.run(asm, [G.Instance(x, x, rows=held)], tag="thaw").outputs
        gate("3 frozen for 2 s, then FDBK down to 60: the tail ends in exact silence", not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        # 4. cost
        print("[INFO] cycle meter at the dearest setting: "
              + ", ".join(f"{k} {v}" for k, v in meters.items()) + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
