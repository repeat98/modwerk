#!/usr/bin/env python3
"""Tapekeys' render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. dsp_host
writes knob words but no trig word, so the trig cases run the engine inside a test fixture: its own init and proc
in front of the engine's (renamed), which write the trig word into the frame record on a schedule (a trig every P
blocks from block S, C of them, at sample s) before each call, counting blocks on the dispatcher's a = 1 call.
The engine's bytes are the same. What this cannot see: the composed image, the real dispatcher and allocator, the
panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac x0,y1, no rep, no mpysu/macsu), no label is a prefix
     of another, the state stays inside X:(r7+$00..$40).
  2. Bit for bit the model: dry before any trig; one note running out (CUT and FADE), with and without the split
     at its sample; a long note at the most spread; trigs every few blocks with every knob swept; an FX1 slot
     reading its own word (and not FX2's); knob words with LFO fraction bits; garbage state before init; two seeds.
  3. Silence: MECH 0 with silence in is exact silence; after a note's end the track is back within 1 LSB (MECH full); the FX1 slot's
     buffer stays under $4000 (the guard).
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
STATE_LAST = 0x40
FOREVER = 0x7fffff


def fixture(start, every, count, sample, word_off):
    """engine.asm inside a fixture that writes the trig word on a schedule."""
    eng = SOURCE.read_text().replace("\ninit:\n", "\ntkin:\n").replace("\nproc:\n", "\ntkpr:\n")
    word = R.TRIG | sample
    L = lambda *i: "".join("        " + s + "\n" for s in i)  # noqa: E731
    fx = "init:\n" + L(f"move    #>{start},x0", "move    x0,x:(r7+$41)", f"move    #>{count},x0", "move    x0,x:(r7+$42)",
                       "bra     tkin")
    fx += "proc:\n" + L("clr     b", "move    b1,x1", "move    x:(r7+$41),b", "tst     b", "bne     tkf1", "move    x:(r7+$42),b",
                        "tst     b", "ble     tkf1", f"move    #>${word:06x},x1")
    fx += "tkf1:\n" + L(f"move    x1,x:(r6+${word_off:x})", "tst     a", "beq     tkf3", "move    x:(r7+$41),b", "tst     b",
                        "bne     tkf2", "move    x:(r7+$42),b", "move    #>$1,x0", "sub     x0,b", "move    b1,x:(r7+$42)",
                        f"move    #>{every},b")
    fx += "tkf2:\n" + L("move    #>$1,x0", "sub     x0,b", "move    b1,x:(r7+$41)")
    fx += "tkf3:\n" + L("bra     tkpr")
    head, _, body = eng.partition("; CYCLES_FORWARD_BRANCHES\n")
    return head + "; CYCLES_FORWARD_BRANCHES\n" + fx + body


def main():
    G.require_tools(HERE)
    gate = G.Gates("tapekeys")
    with G.workdir("tapekeys-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        cache = {}

        def fixed(start, every, count, sample, word_off=0x12):
            key = (start, every, count, sample, word_off)
            if key not in cache:
                p = work / ("fx_%d_%d_%d_%d_%x.asm" % key)
                p.write_text(fixture(*key))
                cache[key] = G.assemble(p, work)
            return cache[key]

        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            a = fixed(0, 2756, FOREVER, 0)            # a note every 2 s, the audit's signals played through it
            for path in G.render_fx_audit(a, plan, renders, R.DEAREST[:5] + (127,) + R.DEAREST[6:]):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.lower().startswith(a.lower())]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$40)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. bit for bit the model
        def same(name, inst, sched=None, split=0, base=0x4000, word_off=0x12, **kw):
            raw_model = kw.pop("raw_model", None)
            a = fixed(*sched, word_off) if sched else asm
            tag = "img_%x_%s" % (base, "_".join(map(str, sched + (word_off,))) if sched else "plain")
            kw["image"] = a.image(x={G.ALLOC_AT: base}, name=tag)      # its own file: images share a default name
            r = G.run(a, [inst], split=split or None, **kw)
            raws = R.trigs(sched[1], sched[3], sched[2], sched[0], word=word_off) if sched else None
            rows = inst.rows or {0: inst.knobs}
            want = R.render(inst.left, inst.right, rows, split=split, raws=raws, raw=raw_model, base=base)
            gate.same(name, r.outputs[0], want[:2])
            return r

        n = 16 * 1500
        nlong = 16 * 6000                                       # 2.2 s: a 1 s tape runs out and its clunk dies
        tl, ll = G.tone(220, 0.8, nlong), G.noise(nlong, 0.6, 3)
        nl, nr = G.noise(n, 0.6, 1), G.noise(n, 0.6, 2)
        t = G.tone(220, 0.8, n)
        k1 = (0,) + R.DEFAULTS[1:]                              # TAPE 1 s: the note runs out inside the render
        k1f = k1[:6] + (1,) + k1[7:]
        same("2 dry before any trig, defaults", G.Instance(nl, nr, knobs=R.DEFAULTS))
        same("2 dry before any trig, dearest", G.Instance(t, nl, knobs=R.DEAREST))
        same("2 one note, TAPE 1 s, CUT", G.Instance(tl, ll, knobs=k1), sched=(3, 1, 1, 9))
        same("2 one note, TAPE 1 s, CUT, the split at its sample", G.Instance(tl, ll, knobs=k1), sched=(3, 1, 1, 9), split=9)
        same("2 one note, TAPE 1 s, FADE, MECH full (the return clunk)", G.Instance(tl, ll, knobs=k1f[:4] + (127,) + k1f[5:]), sched=(0, 1, 1, 0))
        meters = {}
        far = (11, 0, 127, 127, 60, 127, 0, 127)
        meters["a long note, every feature"] = same("2 a long note: TAPE 12 s, SPRD and GTUP full", G.Instance(t, t, knobs=far),
                                                    sched=(1, 1, 1, 3)).meter
        rows, blk = {0: R.DEFAULTS}, 40
        for slot in range(9):
            for v in ((0, 11, 5) if slot == 0 else ((0, 1, 0) if slot == 6 else (0, 127, 64))):
                row = list(R.DEFAULTS)
                row[slot] = v
                rows[blk] = tuple(row)
                blk += 40
        rows[blk] = R.DEAREST
        meters["notes every 30 blocks, knobs swept"] = same("2 a note every 30 blocks, every knob swept",
                                                           G.Instance(nl, nr, rows=rows), sched=(2, 30, FOREVER, 6)).meter
        same("2 the same with the split at the trigs' sample", G.Instance(nl, nr, rows=rows), sched=(2, 30, FOREVER, 6), split=6)
        meters["a note every block"] = same("2 a note every block (DEAREST)", G.Instance(t, nl, knobs=R.DEAREST),
                                            sched=(0, 1, FOREVER, 12), split=12).meter
        same("2 an FX1 slot reads its own word (r6+$18)", G.Instance(t, nr, knobs=k1), sched=(2, 1, 1, 4), base=0x1000,
             word_off=0x18)
        same("2 an FX1 slot ignores FX2's word", G.Instance(t, nr, knobs=k1), sched=(2, 1, 1, 4), base=0x1000)
        word = (R.DEFAULTS[1] << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS), sched=(1, 40, FOREVER, 2),
             pwords=[(0, 1, word)], raw_model={1: word})
        same("2 garbage state before init", G.Instance(nl, nr, rows=rows), sched=(2, 30, FOREVER, 6), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       fixed(2, 30, FOREVER, 6), [G.Instance(nl, nr, rows=rows), G.Instance(t, nl, knobs=R.DEAREST)])

        # 3. silence and the slot's bounds
        z = [0] * n
        quiet = tuple(0 if s in (4, 8) else v for s, v in enumerate(R.DEAREST))
        a = fixed(0, 20, FOREVER, 5)
        (l, r), = G.run(a, [G.Instance(z, z, knobs=quiet)], image=a.image(name="zero"), tag="zero").outputs
        gate("3 MECH and CLIK 0: silence in, silence out, notes playing", not any(l + r))
        a = fixed(0, 1, 1, 0)
        (l, r), = G.run(a, [G.Instance(tl, tl, knobs=(0, 0, 127, 127, 127, 127, 0, 127, 127))], image=a.image(name="end"), tag="end").outputs
        q = int(1.9 * G.FS)
        back = max([abs(a - b) for a, b in zip(l[q:], tl[q:])] + [abs(a - b) for a, b in zip(r[q:], tl[q:])] + [0])
        gate("3 after a note's end and its clunk the track is back, within 1 LSB (TAPE 1 s, CUT, MECH and CLIK full, MIX 127)",
             len(l) > q + 1000 and any(a != b for a, b in zip(l[:G.FS // 2], tl)) and back <= 1, f"(at most {back})")
        for base in (0x1000, 0x1c00, 0x2800, 0x3400):
            a = fixed(0, 25, FOREVER, 0, 0x18)
            res = G.run(a, [G.Instance(t, nl, knobs=far)], image=a.image(x={G.ALLOC_AT: base}, name="g%x" % base),
                        guard=True, tag="guard")
            gate(f"3 an FX1 slot at ${base:04x} writes inside its 3,072 words", not res.stray[0] and not res.clobbers[0],
                 str(res.stray[0])[:120])

        # 4. cost
        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items()) + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
