#!/usr/bin/env python3
"""VCA Comp's render gate: engine.asm assembled and run in dsp_host, held to reference.py's model.

    python3 -B verify.py                              (needs the DSP tools; under a minute)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. The key bus is
planted in the image as the base's tap would leave it (a seed mark, a counter, 32 words a track); nothing here runs
the base's tap itself. What this cannot see: the composed image, the real dispatcher, the panel and the sound on a
unit.

Gates:
  1. Every instruction decodes as written: no mpysu/macsu, no rep, every product the signed mpy/mac x0,y1 form, no
     label a prefix of another, and the state inside X:(r7+$00..$07).
  2. Bit for bit the model: defaults, the dearest setting, every knob swept over its range, HARD and SOFT, a trig
     split every block, a knob word carrying an LFO's fraction bits, garbage state before init, two instances; the
     key from this core's bus, from the other core's window (both halves) and with a split; a key bus that is not
     live keys the track itself. The same output with the state filled from two seeds.
  3. MIX 0 is the input bit for bit; so is any MIX below the threshold at OUT 64.
  4. Silence in is exact silence out.
  5. The cycle meter at the dearest setting, printed for TESTING.md.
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
STATE_LAST = 0x07


def row(**kw):
    r = list(R.DEFAULTS)
    for name, value in kw.items():
        r[R.KNOBS.index(name.upper())] = value
    return tuple(r)


def sweep():
    """Every knob over its range, one at a time, then the dearest setting and back."""
    rows, block = {0: R.DEFAULTS}, 8
    for name, values in (("THRS", (0, 127, 40)), ("RATI", (0, 127, 100)), ("OUT", (0, 127, 64)),
                         ("MIX", (0, 64, 127)), ("KNEE", (0, 1)), ("KEY", (9, 3, 0))):
        for v in values:
            rows[block] = row(**{name: v})
            block += 12
    rows[block], rows[block + 1], rows[block + 30] = R.DEAREST, R.DEFAULTS, R.DEAREST
    return rows


def bus(track, counter, pattern, key=None):
    """Y words as the base's key bus leaves them on the core of `track` (X:$420): the seed mark, the counter, every
    slot of this core's bus and of both windows silent, and `pattern` (32 words) only in the slot the reader contract
    names for KEY `key` (T1..T8), so a reader that picks the wrong track or generation hears silence."""
    y = {}
    half = (track & 4) << 13
    y[0x3bdfe - half], y[0x3bdff - half] = 0x010000, counter
    for i in range(0x200):
        y[0x7e00 + i] = y[0x33e00 + i] = y[0x3be00 + i] = 0
    if key is not None:
        k = key - 1
        if (k & 4) == (track & 4):
            slot = 0x7e00 + k * 0x40                                   # this core's bus
        else:                                                          # the other core's region, two generations back
            slot = (0x33e00 if track < 4 else 0x3be00) + ((k & 3) * 4 + (counter + 2) % 4) * 0x20
        for i, w in enumerate(pattern):
            y[slot + i] = w
    return y


def records(y):
    """The planted Y words as image records, one per run of addresses."""
    out, keys = [], sorted(y)
    start = prev = keys[0]
    for a in keys[1:] + [None]:
        if a != prev + 1:
            out.append((G.Y, start, [y[k] & 0xffffff for k in range(start, prev + 1)]))
            start = a
        prev = a
    return out


def main():
    G.require_tools(HERE)
    gate = G.Gates("vca-comp")
    with G.workdir("vca-comp-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            for path in G.render_fx_audit(asm, plan, renders, R.DEAREST):
                print(path.name, flush=True)
            return

        # 1. decodes as written
        problems = G.trap_problems(asm, forms=("x0,y1",))
        gate("1 decodes as written: signed mpy/mac x0,y1, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", SOURCE.read_text(), re.M)
        clashes = [(a, b) for a in labels for b in labels if a != b and b.startswith(a)]
        gate("1 no label is a prefix of another (dsp_asm resolves labels by prefix)", not clashes, str(clashes))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$07)", bool(offsets) and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})" if offsets else "(no state)")

        # 2. bit for bit the model
        n = 16 * 400
        nl, nr = G.noise(n, 0.7, 1), G.noise(n, 0.7, 2)
        t = G.tone(110, 0.9, n)
        ramp = [round(v * i / n) for i, v in enumerate(G.tone(220, 0.95, n))]
        meters = {}

        def same(name, inst, image=None, y=None, track=0, raw=None, **kw):
            r = G.run(asm, [inst], image=image, split=kw.get("split"), pwords=kw.get("pwords"), dirty=kw.get("dirty"))
            want = R.render(inst.left, inst.right, inst.rows or {0: inst.knobs}, split=kw.get("split") or 0, raw=raw,
                            y=y, track=track)
            gate.same(name, r.outputs[0], want[:2])
            return r

        same("2 defaults, stereo noise", G.Instance(nl, nr, knobs=R.DEFAULTS))
        meters["dearest"] = same("2 dearest, a loud tone and noise", G.Instance(t, nl, knobs=R.DEAREST)).meter
        same("2 HARD knee, a rising tone", G.Instance(ramp, ramp, knobs=row(knee=0, rati=127, thrs=60)))
        same("2 SOFT knee, a rising tone", G.Instance(ramp, ramp, knobs=row(rati=127, thrs=60)))
        same("2 OUT at both ends", G.Instance(nl, nr, rows={0: row(out=0), 100: row(out=127, thrs=127)}))
        same("2 knob automation", G.Instance(nl, nr, rows=sweep()))
        same("2 a trig split every block", G.Instance(nl, nr, rows=sweep()), split=5)
        word = (40 << 16) | 0xb700
        same("2 a THRS word with an LFO's fraction bits", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0, word)], raw={0: word})
        kword = (1 << 16) | 0x5a00
        same("2 a KNEE word with slot 7's bits set", G.Instance(nl, nr, knobs=R.DEFAULTS),
             pwords=[(0, 0xc, kword)], raw={0xc: kword})
        same("2 garbage state before init", G.Instance(nl, nr, rows=sweep()), dirty=0x5a5a5a)
        gate.two_seeds("2 the same output from state filled with two seeds: nothing read before it is written",
                       asm, [G.Instance(nl, nr, rows=sweep()), G.Instance(t, nl, knobs=R.DEAREST)])
        ka, kb = row(knee=0), R.DEAREST
        a, b = G.run(asm, [G.Instance(nl, nr, knobs=ka), G.Instance(t, t, knobs=kb)]).outputs
        gate.same("2 two instances: the first", a, R.render(nl, nr, {0: ka})[:2])
        gate.same("2 two instances: the second", b, R.render(t, t, {0: kb})[:2])

        # the key bus: a loud 16-sample pattern keys a quiet track
        pattern = [round(0.9 * R.Q * (1 if (i // 2) % 8 < 4 else -1)) for i in range(32)]
        quiet = G.tone(330, 0.2, n)
        for name, track, key, counter in (("this core's bus (T1 keyed by T2)", 0, 2, 1),
                                          ("the other core's window (T1 keyed by T6)", 0, 6, 3),
                                          ("the other core's window (T7 keyed by T3)", 6, 3, 2),
                                          ("this core's bus (T5 keyed by T8)", 4, 8, 0)):
            y = bus(track, counter, pattern, key)
            image = asm.image(extra=records(y), x={0x420: track})
            r = same(f"2 KEY from {name}", G.Instance(quiet, quiet, knobs=row(key=key, thrs=100)), image=image, y=y,
                     track=track)
            gate(f"2 KEY from {name}: the key's slot pushes the track down", r.outputs[0][0] != quiet[:n])
        y = bus(0, 1, pattern, 6)
        y.update({a: w for a, w in bus(0, 1, pattern, 2).items() if w})
        image = asm.image(extra=records(y), x={0x420: 0})
        same("2 KEY from the window with a trig split every block", G.Instance(quiet, quiet, rows={
            0: row(key=6, thrs=80), 100: row(key=2, thrs=80), 200: row(key=0, thrs=80)}), image=image, y=y, split=5)
        dead = dict(y)
        dead[0x3bdfe] = 0x010001
        image = asm.image(extra=records(dead), x={0x420: 0})
        r = G.run(asm, [G.Instance(quiet, quiet, knobs=row(key=6, thrs=80))], image=image)
        gate.same("2 a key bus with no seed mark: the track keys itself", r.outputs[0],
                  R.render(quiet, quiet, {0: row(key=0, thrs=80)})[:2])

        # 3. passthrough
        (l, r_), = G.run(asm, [G.Instance(nl, nr, knobs=row(mix=0, thrs=0, rati=127, out=127))], tag="mix0").outputs
        gate("3 MIX 0: the input bit for bit, however hard it compresses", (l, r_) == (nl[:len(l)], nr[:len(r_)]))
        soft = G.tone(440, 0.05, n)
        (l, r_), = G.run(asm, [G.Instance(soft, soft, knobs=row(thrs=127, mix=64, knee=0))], tag="below").outputs
        gate("3 below the threshold at OUT 64: the input bit for bit", (l, r_) == (soft[:len(l)], soft[:len(r_)]))

        # 4. silence
        z = [0] * n
        for name, knobs in (("defaults", R.DEFAULTS), ("dearest", R.DEAREST), ("every knob at 0", (0,) * 7),
                            ("OUT 127", row(out=127))):
            (l, r_), = G.run(asm, [G.Instance(z, z, knobs=knobs)], tag="zero").outputs
            gate(f"4 silence in, silence out at {name}", not any(l + r_))

        # 5. cost
        print("[INFO] cycle meter at the dearest setting: " + ", ".join(f"{k} {v}" for k, v in meters.items())
              + " executed instructions a sample")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
