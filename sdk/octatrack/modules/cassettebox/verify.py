#!/usr/bin/env python3
"""Cassettebox's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS [--deck N]

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host, whose
allocator hands the instance Y:$4000 (an FX2-sized slot; one gate below hands it $2000, an FX1-sized slot). Knobs
arrive as value << 16; DECK is slot 6 (bits 16-23 of r6+$c). What this cannot see: the composed image, the real
dispatcher and allocator, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written (signed mpy/mac in the operand orders of SIGNED, no rep, no mpysu/macsu),
     no label is a prefix of another (case-blind), the state stays inside X:(r7+$00..$77), and proc returns with every
     modifier register it set to a modulus linear again.
  2. Bit for bit the model: every DECK at its defaults, its dearest and with every knob at 127, each knob alone at
     127, every knob swept, AGE wearing a tape for 12 s, AGE 1 and 10 holding it, a 5-frame trig split every block, a knob word carrying an
     LFO's fraction bits, garbage state before init, state from two seeds, and two real FX1 bases; a trig split at every
     position 1-15 at each DECK with every knob moving; eight instances on each core in turn, each on a buffer of its
     own, under -guard; and the buffer: +$400..+$7ff written, nothing outside it written or read.
  3. MIX 0 is the track exactly, 256 samples late (the tape's centre, so MIX never combs); with HISS, DUST and AGE at 0,
     silence in is exact silence out and a burst's tail ends in exact silence, at every DECK.
  4. The cycle meter, printed for TESTING.md: every DECK at its defaults, its dearest and every knob at 127.
"""
import pathlib
import re
import struct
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
STATE_LAST = 0x77
# the operand orders dsp_asm encodes as signed products (the others come out as mpysu/macsu: TRAPS.md)
SIGNED = ("x0,y1", "x0,x0", "y0,x0", "y1,x1", "x1,x0", "x1,y0", "y1,y0", "y0,y0")
NAMES = {name.lower(): i for i, name in enumerate(R.KNOBS)}


def knobs(base=R.DEFAULTS, **kw):
    row = list(base) + [0] * (12 - len(base))
    for name, value in kw.items():
        row[NAMES[name]] = value
    return tuple(row)


def main():
    G.require_tools(HERE)
    gate = G.Gates("cassettebox")
    with G.workdir("cassettebox-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            d = int(sys.argv[sys.argv.index("--deck") + 1]) if "--deck" in sys.argv else 1
            for path in G.render_fx_audit(asm, plan, renders, knobs(R.DEAREST, deck=d)):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=SIGNED)
        gate("1 decodes as written: signed products only, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        text = SOURCE.read_text()
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", text, re.M)]
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)] + [l for l in set(labels) if labels.count(l) > 1]
        gate("1 no label is a prefix of another, case-blind (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        # Every modifier register proc sets to a modulus is linear again where proc returns (cbzz): the code that
        # runs after an effect addresses with them (every published effect resets them; dsp_host cannot hear it).
        bent = sorted(set(re.findall(r"move\s+#>?\$(?!ffffff)[0-9a-fA-F]+,(m[0-7])", text)))
        tail = text[text.index("\ncbzz:"):]
        tail = tail[:tail.index("rts")]
        unreset = [m for m in bent if not re.search(r"move\s+#>?\$ffffff," + m + r"\b", tail)]
        gate("1 proc leaves every modifier register it bends linear again (" + ", ".join(bent) + ")", bool(bent) and not unreset, str(unreset))
        far = [l.strip() for l in text.splitlines() if re.search(r"\blua\s+\(r[0-7]\+\$([0-9a-fA-F]+)\)", l)
               and int(re.search(r"\(r[0-7]\+\$([0-9a-fA-F]+)\)", l).group(1), 16) > 0x3f]
        gate("1 every lua (Rn+aa) offset is within its 7 bits (at most $3f)", not far, "; ".join(far))
        offsets = G.state_offsets(text)
        gate("1 state inside X:(r7+$00..$77)", bool(offsets) and offsets[-1] <= STATE_LAST, f"(highest ${offsets[-1]:02x})")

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

        meters = {}
        full = (127,) * 12
        for d, dname in enumerate(R.DECKS):
            meters[dname] = same(f"2 {dname} at the defaults", G.Instance(tl, nl, knobs=knobs(deck=d))).meter
            meters["dear " + dname] = same(f"2 {dname} at its dearest", G.Instance(tl, nl, knobs=knobs(R.DEAREST, deck=d))).meter
            meters["full " + dname] = same(f"2 {dname} with every knob at 127", G.Instance(nl, nr, knobs=knobs(full, deck=d))).meter
        quiet = (0, 0, 0, 0, 0, 127, 0, 0, 0, 0, 0, 0)
        for name in R.KNOBS:
            if name in ("DECK", "MIX"):
                continue
            same(f"2 {name} alone at 127 (HIFI)", G.Instance(tl, nl, knobs=knobs(quiet, **{name.lower(): 127})))
        rows, block = {0: R.DEFAULTS}, 40
        for slot, values in (("drft", (0, 127, 60)), ("flut", (0, 127, 40)), ("driv", (0, 127, 50)), ("hiss", (127, 0, 30)),
                             ("gaps", (127, 0, 40)), ("mix", (0, 127, 90)), ("deck", (0, 2, 1)), ("wide", (127, 0, 50)),
                             ("dust", (127, 0, 20)), ("glch", (127, 0, 30)), ("tone", (127, 0, 40)), ("age", (127, 0, 60))):
            for value in values:
                rows[block] = knobs(rows[max(rows)], **{slot: value})
                block += 120
        same("2 every knob swept", G.Instance(nl, nr, rows=rows))
        long_n = 16 * 33000
        ll, lr = G.noise(long_n, 0.5, 5), G.noise(long_n, 0.5, 6)
        same("2 AGE 127 wearing the tape for 12 s, HOME, every artifact up", G.Instance(ll, lr, knobs=knobs(
            drft=64, flut=64, hiss=64, gaps=64, dust=64, glch=64, age=127)))
        hold = knobs(drft=64, flut=64, hiss=64, gaps=64, dust=64, glch=64, age=127)
        same("2 AGE 1 and 10 hold a worn tape, 11 and 127 wear it on, 0 resets it", G.Instance(ll, lr, rows={
            0: hold, 6000: knobs(hold, age=1), 10000: knobs(hold, age=10), 14000: knobs(hold, age=11),
            17000: knobs(hold, age=127), 22000: knobs(hold, age=0)}))
        same("2 a trig split every block", G.Instance(nl, nr, rows=rows), split=5)
        word = (100 << 16) | 0xb700
        same("2 a knob word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS), pwords=[(0, 0, word)], raw={0: word})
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
                       asm, [G.Instance(nl, nr, rows=rows)])
        # 0x1c00 and 0x3400 are real FX1 bases aligned to 1024 but not 2048: the ring's modulus must hold there
        for fx1 in (0x1c00, 0x3400):
            same(f"2 an FX1 slot at ${fx1:04x} runs the same tape", G.Instance(nl, nr, rows=rows),
                 image=asm.image(x={G.ALLOC_AT: fx1}, name=f"fx1-{fx1:x}"), base=fx1)

        # every split position with every knob moving
        m = 16 * 60
        for d, dname in enumerate(R.DECKS):
            moving = {b: knobs([(k * 37 + b * (11 + 2 * k)) % 128 for k in range(12)], deck=d) for b in range(0, 60, 3)}
            wrong = [split for split in range(1, 16)
                     if G.run(asm, [G.Instance(tl[:m], nr[:m], rows=moving)], split=split).outputs[0]
                     != tuple(R.render(tl[:m], nr[:m], moving, split=split)[:2])]
            gate(f"2 {dname}: a trig split at each position 1-15, every knob moving", not wrong, f"(differs at {wrong})" if wrong else "")
        # eight at once on a core, each on a 2,048-word buffer of its own (dsp_host gives instance k entry 2k)
        bases = [0x4000 + 0x800 * k for k in range(8)]
        apart = asm.image(x={G.ALLOC_AT + 2 * k: at for k, at in enumerate(bases)}, name="eight")
        for core in (0, 1):
            eight = [G.Instance(tl[:m] if k % 2 else nl[:m], nr[:m], core=core, split=(0, 5, 0, 11, 1, 0, 15, 8)[k],
                                knobs=knobs(R.DEAREST if k % 3 else R.DEFAULTS, deck=k % 4)) for k in range(8)]
            r8 = G.run(asm, eight, image=apart, image_b=apart, dirty=0x5a5a5a, guard=0x800)
            for k, inst in enumerate(eight):
                if k == 6:
                    continue    # dsp_host writes a word of its own into the seventh (0.1.0's engine differs there too)
                gate.same(f"2 eight instances on core {core}: instance {k}", r8.outputs[k],
                          R.render(inst.left, inst.right, {0: inst.knobs}, split=inst.split or 0, base=bases[k])[:2])
            gate(f"2 eight instances on core {core}: nothing written outside their own blocks",
                 not sum(r8.stray) and not sum(r8.clobbers), f"(stray {r8.stray}, clobbers {r8.clobbers})")
        # the buffer's extent: a page either side of the tape filled with two seeds. Each comes back whole (no write)
        # and the output is the model's both times (no read); of the tape's own words init and proc leave none.
        lo, hi = 0x4000 - 0x400, 0x4000 + 0xc00
        dump = work / "tape.bin"
        for seed in G.SEEDS:
            fill = G.garbage(seed, hi - lo)
            r = G.run(asm, [G.Instance(nl, nr, rows=rows)], image=asm.image(extra=[(G.Y, lo, fill)], name="tape"),
                      extra=("-dumpy", f"{lo:x},{hi:x},{dump}"))
            now = [w & 0xffffff for w in struct.unpack(f"<{hi - lo}I", dump.read_bytes())]
            hit = [lo + i - 0x4000 for i, (a, b) in enumerate(zip(fill, now)) if a & 0xffffff != b]
            gate(f"2 the buffer: +${R.RING_AT:x}..+${R.RING_AT + R.RING - 1:x} written, nothing around it (seed {seed:#x})",
                 min(hit) == R.RING_AT and max(hit) == R.RING_AT + R.RING - 1 and len(hit) > R.RING - 4,
                 f"(+${min(hit):x}..+${max(hit):x}, {len(hit)} words)")
            gate.same(f"2 the buffer: words around the tape are never read (seed {seed:#x})", r.outputs[0], R.render(nl, nr, rows)[:2])

        # 3. the dry and silence
        (l, r), = G.run(asm, [G.Instance(nl, nr, knobs=knobs(mix=0))], tag="dry").outputs
        late = [0] * R.D0
        gate("3 MIX 0 is the track exactly, 256 samples late", l == (late + nl)[:n] and r == (late + nr)[:n])
        z = [0] * n
        x = G.burst(4410, G.FS * 4)
        for d, dname in enumerate(R.DECKS):
            row = knobs(full, deck=d, hiss=0, dust=0, age=0)
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=row)], tag="zero").outputs
            gate(f"3 {dname}: silence in, silence out with HISS, DUST and AGE at 0, everything else at 127", not any(l + r))
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=row)], tag="tail").outputs
            gate(f"3 {dname}: a burst's tail ends in exact silence, HISS, DUST and AGE at 0", not any(l[-G.FS // 2:] + r[-G.FS // 2:]))

        print("[INFO] cycle meter: " + ", ".join(f"{k} {v}" for k, v in meters.items()))
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
