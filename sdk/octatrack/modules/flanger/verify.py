#!/usr/bin/env python3
"""Flanger's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; about a minute)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN into RENDERS with
                                                       the sweep off: DEP 0, FB 120, MAN 127, MIX 127, POL NEG;
                                                       add --swept for the dearest setting with the sweep on)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs
arrive as value << 16; the tempo is written as the frame builder does (tempo24 << 8, r6+$13 on FX2, r6+$19 on
FX1). What this cannot see: the composed image, the real dispatcher, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written: no rep, no mpysu/macsu, every product one of five signed forms; the
     words named by offset inside X:(r7+$00..$3f). The scratch above holds five words a frame, up to $83.
  2. Bit for bit the model: the defaults, the dearest setting, every SYNC value at 120 BPM, a tempo change,
     knob automation over every knob, a trig split every block, a knob word with an LFO's fraction bits, an FX1
     slot (base $1c00, tempo at r6+$19), garbage state before init, two instances with
     their own lines; the same output from state and buffers filled with two seeds.
  3. Through zero: MAN 0, DEP 0, POL NEG, MIX 127 cancels a tone to under -90 dBFS
     (MIX 127 is h = 0.49999, so about -103 dBFS is left); POL POS gives it back delayed 128.
  4. Silence in is exact silence out at FB 0; a burst's tail at the dearest setting settles under -90 dBFS.
  5. The writes stay in [base, base + 2048) (dsp_host -guard).
"""
import pathlib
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
STATE_LAST = 0x3f
# Allocator entries: index 0 (an FX1 slot, X:$255), 1 and 3 (FX2 slots of the first two positions).
ALLOC = {0x255: 0x1c00, 0x256: 0x4000, 0x258: 0x8000}


def knobs12(k):
    """KNOBS order (9 values) to dsp_host's twelve slots: slot 6 is SYNC, slot 8 POL."""
    k = list(k) + [0] * (9 - len(k))
    return k[:6] + [k[6], 0, k[8], 0, 0, 0]


def tempo(bpm, off=0x13, inst=0):
    t24 = round(bpm * 24)
    return [(inst, off, t24 << 8)], {off: t24 << 8}


def main():
    G.require_tools(HERE)
    gate = G.Gates("flanger")
    with G.workdir("flanger-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        image = asm.image(x=ALLOC)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            # the modulation off (DEP 0, SYNC FREE), so its sidebands do not read as aliasing (effects.md);
            # --swept renders the dearest setting with the sweep on, for the residual column
            dear = list(R.DEAREST) if "--swept" in sys.argv else [0, 0, 120, 127, 0, 127, 0, 0, 1]
            dear[6] = 0
            for path in G.render_fx_audit(asm, plan, renders, knobs12(dear), image=image):
                print(path.name, flush=True)
            return

        problems = G.trap_problems(asm, forms=("x0,y1", "y0,x0", "y1,x1", "x1,x0", "x1,y0"))
        gate("1 decodes as written: signed products, no rep, no mpysu/macsu", not problems,
             "; ".join(problems[:4]))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$3f)", offsets and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "")

        n = 16 * 200
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(440, 0.9, n)

        def same(name, left, right, rows, *, pwords=None, model_words=None, base=0x4000, img=image, **kw):
            inst = G.Instance(left, right, rows={b: knobs12(v) for b, v in rows.items()})
            r = G.run(asm, [inst], image=img, pwords=pwords, **kw)
            want = R.render(left, right, rows, base=base, extra=model_words)
            gate.same(name, r.outputs[0], want)
            return r

        meter_def = same("2 defaults, stereo noise", nl, nr, {0: R.DEFAULTS}).meter
        pw, mw = tempo(120)
        meter_dear = same("2 the dearest setting at 120 BPM, a loud tone and noise", t, nl, {0: R.DEAREST},
                          pwords=pw, model_words=mw).meter
        for s, label in enumerate(R.SYNC_LABELS):
            k = list(R.DEFAULTS)
            k[6] = s
            same(f"2 SYNC {label} at 120 BPM", nl, nr, {0: k}, pwords=pw, model_words=mw)
        for bpm in (20, 87.5, 300, 400):
            pw2, mw2 = tempo(bpm)
            k = list(R.DEFAULTS)
            k[6] = 8
            same(f"2 SYNC 1/16 at {bpm} BPM (clamped 30-300, none is 120)", nl, nr, {0: k}, pwords=pw2,
                 model_words=mw2)
        rows, blk = {0: R.DEFAULTS}, 10
        for slot in (0, 1, 2, 3, 5, 6, 8):
            for v in ((0, 127, 64) if slot not in (6, 8) else (0, 8 if slot == 6 else 1, 0)):
                k = list(R.DEFAULTS)
                k[slot] = v
                rows[blk] = tuple(k)
                blk += 10
        rows[blk], rows[blk + 1], rows[blk + 2], rows[blk + 30] = R.DEAREST, R.DEFAULTS, R.DEAREST, R.DEFAULTS
        same("2 knob automation", nl, nr, rows, pwords=pw, model_words=mw)
        same("2 a trig split every block", nl, nr, rows, pwords=pw, model_words=mw, split=5)
        lfo = {0: 0x50b700, 1: 0x7fff00, 2: 0x40ff00, 3: 0x00ff00, 5: 0x7f2200}
        same("2 knob words with an LFO's fraction bits", nl, nr, {0: R.DEFAULTS},
             pwords=[(0, o, w) for o, w in lfo.items()], model_words=lfo)
        pw1, mw1 = tempo(133, off=0x19)
        k = list(R.DEAREST)
        k[6] = 6
        same("2 an FX1 slot: base $1c00, the tempo at r6+$19", nl, nr, {0: k}, pwords=pw1, model_words=mw1,
             base=0x1c00, extra=["-alloc", "0", "-r7", "1"])
        same("2 garbage state before init", nl, nr, rows, pwords=pw, model_words=mw, dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state and buffers filled with two seeds", asm,
                       [G.Instance(nl, nr, rows={b: knobs12(v) for b, v in rows.items()}),
                        G.Instance(t, nl, knobs=knobs12(R.DEAREST))], x=ALLOC, pwords=pw)
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=knobs12(R.DEFAULTS)),
                           G.Instance(t, t, knobs=knobs12(R.DEAREST))], image=image,
                     pwords=[(0, 0x13, 2880 << 8), (1, 0x13, 2880 << 8)]).outputs
        gate.same("2 two instances: the first", a, R.render(nl, nr, {0: R.DEFAULTS}, extra=mw))
        gate.same("2 two instances: the second", b, R.render(t, t, {0: R.DEAREST}, base=0x8000, extra=mw))

        # 3. through zero
        k = list(R.DEFAULTS)
        k[1], k[2], k[3], k[5], k[8] = 0, 64, 0, 127, 1
        (l, r), = G.run(asm, [G.Instance(t, t, knobs=knobs12(k))], image=image).outputs
        tail = [abs(v) for v in l[2000:] + r[2000:]]
        gate("3 POL NEG at the zero point cancels a tone to under -90 dBFS", max(tail) < G.Q * 10 ** (-90 / 20), f"(peak {max(tail)} LSB)")
        k[8] = 0
        (l, r), = G.run(asm, [G.Instance(t, t, knobs=knobs12(k))], image=image).outputs
        err = max(abs(l[i] - t[i - R.D0]) for i in range(2000, n))
        gate("3 POL POS at the zero point is the track 128 samples late", err <= 2, f"(worst {err} LSB)")

        # 4. silence and settling
        z = [0] * n
        for kk in (R.DEFAULTS, (0,) * 9):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs12(kk))], image=image).outputs
            gate(f"4 silence in, silence out at {dict(zip(R.KNOBS, kk))}", not any(l + r))
        m = G.FS * 3
        x = G.burst(4410, m)
        dear = list(R.DEAREST)
        dear[6] = 0
        (l, r), = G.run(asm, [G.Instance(x, x, knobs=knobs12(dear))], image=image).outputs
        peak = max(abs(v) for v in l[-G.FS // 2:] + r[-G.FS // 2:])
        gate("4 a burst's tail settles under -90 dBFS at FB 120", peak < G.Q * 10 ** (-90 / 20), f"(peak {peak} LSB)")

        # 5. bounds
        res = G.run(asm, [G.Instance(nl, nr, knobs=knobs12(R.DEAREST)),
                          G.Instance(t, t, knobs=knobs12(R.DEAREST))], image=image, guard=0x800, check=False)
        gate("5 writes stay inside each instance's 2,048 words", res.returncode == 0 and not any(res.stray)
             and not any(res.clobbers), f"(exit {res.returncode}, stray {res.stray})")

        print(f"[INFO] cycle meter: {meter_def} a sample at the defaults, {meter_dear} at the dearest setting")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
