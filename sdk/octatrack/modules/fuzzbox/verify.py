#!/usr/bin/env python3
"""Fuzzbox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)
    python3 -B verify.py --fx-audit PLAN RENDERS --mode N   (the same in mode N: 0 SUST, 1 VINT, 2 CLIP, 3 OCTV)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs
arrive as value << 16; MODE is slot 6, in bits 16-23 of r6+$c. What this cannot see: the composed image, the
real dispatcher, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product in one of the operand orders
     dsp_asm encodes signed (SIGNED; the disassembly is compared with the source), no label a prefix of
     another, and the state inside X:(r7+$00..$4f).
  2. Bit for bit the model: each mode at the defaults and at the dearest setting, every knob swept over its
     range in each mode, MODE changed mid-render (the fade), a 5-frame trig split every block, a knob word
     carrying an LFO's fraction bits, garbage in the state block before init, and two instances with their
     own knobs and modes. The same output with the state filled from two seeds. A trig split at every
     position 1-15 in each mode with the knobs moving, and eight instances on each core in turn, under -guard.
  3. Silence in is exact silence out in every mode at the defaults, the dearest setting and every knob at 0;
     a burst's tail ends in exact silence in every mode.
  4. The cycle meter per mode, printed for TESTING.md and evidence/performance.json.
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
STATE_LAST = 0x4f      # the last word of X:(r7+...) the module may use
MODE_SLOT = 6
# the operand orders dsp_asm encodes as signed products (the others come out as mpysu/macsu: TRAPS.md)
SIGNED = ("x0,y1", "x0,x0", "y0,x0", "y1,x1", "x1,x0", "x1,y0", "y1,y0", "y0,y0")


def with_mode(knobs, mode):
    row = list(knobs)
    row[MODE_SLOT] = mode
    return tuple(row)


def rows_over_ranges(mode):
    """Every knob swept over its range in one mode, one at a time, then a one-block step and back."""
    base = with_mode(R.DEFAULTS, mode)
    dear = with_mode(R.DEAREST, mode)
    rows, block = {0: base}, 10
    for slot in (0, 1, 2, 3, 8):
        for value in (0, 127, 64):
            row = list(base)
            row[slot] = value
            rows[block] = tuple(row)
            block += 10
    rows[block], rows[block + 1], rows[block + 2] = dear, base, dear
    rows[block + 30] = base
    return rows


def rows_mode_changes():
    """MODE changed while playing: each pair of modes, held long enough for the fade to finish, and once
    changed back before the fade reaches zero."""
    rows, block = {0: with_mode(R.DEFAULTS, 0)}, 20
    for mode in (1, 2, 3, 0, 3, 2, 1, 0):
        rows[block] = with_mode(R.DEFAULTS, mode)
        block += 120
    rows[block] = with_mode(R.DEFAULTS, 2)
    rows[block + 2] = with_mode(R.DEFAULTS, 0)
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("fuzzbox")
    with G.workdir("fuzzbox-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            mode = int(sys.argv[sys.argv.index("--mode") + 1]) if "--mode" in sys.argv else 0
            for path in G.render_fx_audit(asm, plan, renders, with_mode(R.DEAREST, mode)):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=SIGNED)
        gate("1 decodes as written: signed products only, no rep, no mpysu/macsu", not problems,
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
            r = G.run(asm, [inst], split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"))
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=kw.get("split") or 0, raw=raw)
            gate.same(name, r.outputs[0], want[:2])
            return r

        meters = {}
        for mode, word in enumerate(R.MODE_NAMES):
            same(f"2 {word} defaults, stereo noise", G.Instance(nl, nr, knobs=with_mode(R.DEFAULTS, mode)))
            meters[word] = same(f"2 {word} dearest, a loud tone and noise",
                                G.Instance(t, nl, knobs=with_mode(R.DEAREST, mode))).meter
            same(f"2 {word} knob automation", G.Instance(nl, nr, rows=rows_over_ranges(mode)))
        long_n = 16 * 900
        ll, lr = G.noise(long_n, 0.5, 4), G.noise(long_n, 0.5, 5)
        same("2 MODE changed while playing: the fade and the swap", G.Instance(ll, lr, rows=rows_mode_changes()))
        same("2 MODE changed with a trig split every block", G.Instance(ll, lr, rows=rows_mode_changes()), split=5)
        loud = [round(v * 0.9) for v in G.tone(110, 0.9, long_n)]
        quiet = G.tone(110, 0.03, long_n)
        same("2 the follower on a loud track, then a quiet one (each mode)", G.Instance(loud[:long_n // 2] + quiet[long_n // 2:], ll,
             rows={0: with_mode(R.DEFAULTS, 0), 200: with_mode(R.DEFAULTS, 1), 400: with_mode(R.DEFAULTS, 2), 600: with_mode(R.DEFAULTS, 3)}))
        same("2 SPUT 127 on a decaying tone (OCTV)", G.Instance([round(v * (1 - i / long_n)) for i, v in enumerate(loud)], lr,
             knobs=with_mode(R.DEAREST, 3)))
        rows = rows_over_ranges(0)
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        same("2 a trig split every block (OCTV)", G.Instance(nl, nr, rows=rows_over_ranges(3)), split=5)
        word = (R.DEFAULTS[0] << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0, word)], raw={0: word})
        mword = (1 << 16) | 0x5a00
        same("2 a MODE word with companion bits set", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0xc, mword)], raw={0xc: mword})
        old = 64 << 8
        r_old = same("2 a Part saved with 0.1.0: slot 7 holds the donor's 64, ignored", G.Instance(nl, nr, knobs=R.DEFAULTS),
                     pwords=[(0, 0xc, old)], raw={0xc: old})
        gate.same("2 ... and the same output as SPUT 0 at the defaults", r_old.outputs[0], R.render(nl, nr, {0: R.DEFAULTS})[:2])
        sword = (127 << 16) | 0x5a7f
        same("2 SPUT 127 with slot 9's byte and the low byte set (OCTV)", G.Instance(nl, nr, knobs=with_mode(R.DEFAULTS, 3)),
             pwords=[(0, 0xd, sword)], raw={0xd: sword})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), dirty=0x5a5a5a)
        # what another effect may leave behind: odd modifiers, offsets and addresses before init and before proc
        # (init must keep r1, n1 and m1; the dispatcher sets r0, r6, r7 and n7 and needs m0, m6 and m7 linear)
        stale = "".join(f"        move    #>$000003,m{k}\n        move    #>$001235,n{k}\n        move    #>$004321,r{k}\n" for k in range(2, 6))
        after = G.assemble(f"stale_i:\n{stale}        bra     init\nstale_p:\n        move    #>$000003,m1\n{stale}        bra     proc\n"
                           + SOURCE.read_text(), work, name="stale")
        after.syms.update(init=after.syms["stale_i"], proc=after.syms["stale_p"])
        gate.same("2 registers left odd by another effect before init and proc",
                  G.run(after, [G.Instance(nl, nr, rows=rows)], split=5).outputs[0], R.render(nl, nr, rows, split=5)[:2])
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=rows_mode_changes()),
                             G.Instance(t, nl, knobs=with_mode(R.DEAREST, 3))])
        ka, kb = with_mode(R.DEFAULTS, 1), with_mode(R.DEAREST, 3)
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=ka), G.Instance(t, t, knobs=kb)]).outputs
        gate.same("2 two instances: the first", a, R.render(nl, nr, {0: ka})[:2])
        gate.same("2 two instances: the second", b, R.render(t, t, {0: kb})[:2])

        # every split position, and eight instances on one core; the knobs move all the time
        m = 16 * 48
        for mode, word in enumerate(R.MODE_NAMES):
            rows = {b: tuple((k * 37 + b * (11 + 2 * k)) % 128 if k in (0, 1, 2, 3, 8) else 0 for k in range(9))
                    for b in range(0, 48, 3)}
            rows = {b: with_mode(row, mode) for b, row in rows.items()}
            wrong = [split for split in range(1, 16)
                     if G.run(asm, [G.Instance(t[:m], nr[:m], rows=rows)], split=split).outputs[0]
                     != tuple(R.render(t[:m], nr[:m], rows, split=split)[:2])]
            gate(f"2 {word}: a trig split at each position 1-15, knobs moving", not wrong, f"(differs at {wrong})" if wrong else "")
        for core in (0, 1):
            many = [G.Instance(t[:m] if k % 2 else nl[:m], nr[:m], core=core, split=2 * k + core,
                               knobs=with_mode(R.DEAREST if k % 3 else R.DEFAULTS, k % 4)) for k in range(8)]
            r = G.run(asm, many, dirty=0x5a5a5a, guard=True)
            # dsp_host writes a word of its own into the seventh when all eight share a core (dsp_gate's
            # HARNESS_WORD is the same word with four a core): 0.2.1's engine differs there too
            wrong = [k for k, i in enumerate(many) if k != 6
                     and r.outputs[k] != tuple(R.render(i.left, i.right, {0: i.knobs}, split=i.split)[:2])]
            gate(f"2 eight instances on core {core}, each its own knobs, mode and split", not wrong, f"(differs: {wrong})" if wrong else "")
            gate("2 ... and nothing written outside their own blocks", not sum(r.stray) and not sum(r.clobbers),
                 f"(stray {sum(r.stray)}, clobbers {sum(r.clobbers)})")

        # 3. silence
        z = [0] * n
        for mode, word in enumerate(R.MODE_NAMES):
            for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 9)):
                (l, r), = G.run(asm, [G.Instance(z, z, knobs=with_mode(knobs, mode))], tag="zero").outputs
                gate(f"3 {word}: silence in, silence out at {name}", not any(l + r))
            m = G.FS * 2
            x = G.burst(4410, m)
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=with_mode(R.DEAREST, mode))], tag="tail").outputs
            gate(f"3 {word}: a burst's tail ends in silence", not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        # 4. cost
        print("[INFO] cycle meter at the dearest setting: "
              + ", ".join(f"{k} {v}" for k, v in meters.items()) + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
