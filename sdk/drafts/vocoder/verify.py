#!/usr/bin/env python3
"""Vocoder's render gate: vocoder.asm assembled and run in dsp_host.

    python3 -B verify.py                              (needs the DSP tools; about a minute)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image with tables.py's
table at P:0x3000, and dsp_host. Knobs arrive as value << 16. What this cannot see: the composed image,
the real dispatcher, the panel and the sound on a unit.

Gates:
  1. Every instruction decodes as written: no rep, no mpysu/macsu, every product in a signed operand order;
     the state inside X:(r7+$00..$7d), under the $84 limit.
  2. The table: every band 0 dB at its centre, the analysis bands 200 Hz to 6.4 kHz; INC is 2 f / FS for
     every semitone; ATK and REL rise monotonically.
  3. MIX 0 is exact passthrough, with every other knob automated over its range and a trig split.
  4. Silence in is exact silence out at the defaults, the dearest setting and every knob at 0 and at 127;
     a burst's tail ends in exact silence, within 0.3 s at REL 0 and 5 s at REL 127 (the analysis bands are
     cleared after 93 ms of digital silence in, so their limit cycles never reach the followers).
  5. Bands: a sine at analysis band k's centre comes out loudest at synthesis position 3 + 2k + SHFT
     (k = 1, 4, 8; SHFT -3, 0, +1, +3), the carrier noise.
  6. Pitch: on noise, NOTE 48 plays 130.81 Hz, NOTE 69 440 Hz, BEND +63 and -64 on NOTE 60 their
     semitones (11.81 up, 12 down), each within 0.3 %.
  7. Followers: ATK 0 reaches half its level within 6 ms of a tone's start and ATK 127 takes over 20 ms;
     the tail falls 40 dB within 40 ms at REL 0, and is still within 20 dB 150 ms after at REL 127.
  8. A full-scale square into every band at the dearest setting (REL 0) stays bounded and finite (the store's
     limit is the ceiling) and recovers: two seconds of noise after it play at the usual level.
  9. Two instances with different knobs: each renders what it renders alone. A trig split every block
     keeps the level within 0.5 dB. State filled from two seeds before init renders the same.
 10. MIX 0, 32, 64, 96, 127 on noise: neighbouring levels within 3 dB (the effects guide's mix check).
 11. The meter at the dearest setting, with a split, for TESTING.md.
"""
import math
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
import tables as T  # noqa: E402

SOURCE = HERE / "vocoder.asm"
TABLE_AT = 0x3000
STATE_LAST = 0x7d
FORMS = ("x0,y1", "x1,y0", "y1,y0", "y0,x0", "y1,x1")
FS = G.FS
SLOTS = {"NOTE": 0, "BEND": 1, "SHFT": 2, "NOIS": 3, "REL": 4, "MIX": 5, "ATK": 6}
DEFAULTS = {"NOTE": 48, "BEND": 64, "SHFT": 64, "NOIS": 16, "REL": 48, "MIX": 127, "ATK": 16}
DEAREST = {"NOTE": 96, "BEND": 127, "SHFT": 127, "NOIS": 64, "REL": 127, "MIX": 64, "ATK": 0}


def knobs(**kw):
    row = [0] * 12
    for name, value in {**DEFAULTS, **kw}.items():
        row[SLOTS[name]] = value
    return row


def rms(x):
    return math.sqrt(sum(v * v for v in x) / max(len(x), 1)) / G.Q


def db(v):
    return 20 * math.log10(max(v, 1e-12))


def bandpass(x, p):
    """tables.py's band at position p in floating point: where the output's energy sits."""
    g, c1h, c2 = T.band(p)
    y1 = y2 = x1 = x2 = 0.0
    out = []
    for v in x:
        y = g * (v - x2) + 2 * c1h * y1 + c2 * y2
        x2, x1, y2, y1 = x1, v, y1, y
        out.append(y)
    return out


def period_hz(x, f_guess):
    """The output's fundamental near f_guess: the autocorrelation peak, parabola-interpolated."""
    lo, hi = int(FS / (f_guess * 1.1)), int(FS / (f_guess / 1.1)) + 1
    seg = x[:30000]

    def ac(lag):
        return sum(seg[i] * seg[i + lag] for i in range(0, len(seg) - lag, 2))

    vals = {lag: ac(lag) for lag in range(lo - 1, hi + 2)}
    best = max(range(lo, hi + 1), key=vals.get)
    a, b, c = vals[best - 1], vals[best], vals[best + 1]
    shift = 0.5 * (a - c) / (a - 2 * b + c) if a - 2 * b + c else 0
    return FS / (best + shift)


def main():
    G.require_tools(HERE)
    gate = G.Gates("vocoder")
    with G.workdir("vocoder-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work, replace={"$fab1e0": f"${TABLE_AT:x}"})
        table = [(G.P, TABLE_AT, list(T.TABLE))]
        image = asm.image(extra=table)

        def render(left, right=None, split=None, **kw):
            r = G.run(asm, [G.Instance(left, right, knobs=knobs(**kw), split=split)], image=image)
            return r.outputs[0]

        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            for path in G.render_fx_audit(asm, plan, renders, knobs(**DEAREST), image=image):
                print(path.name, flush=True)
            return

        # 1
        problems = G.trap_problems(asm, forms=FORMS)
        gate("1 decodes as written: signed products, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        offsets = G.state_offsets(SOURCE.read_text())
        gate("1 state inside X:(r7+$00..$7d)", offsets[-1] <= STATE_LAST, f"(highest displacement ${offsets[-1]:02x}; the bands, to $7d, through pointers)")

        # 2
        peaks = []
        for p in range(T.POSITIONS):
            g, c1h, c2 = T.band(p)
            w = 2 * math.pi * T.centre(p) / FS
            z = complex(math.cos(w), math.sin(w))
            peaks.append(abs(g * (1 - z ** -2) / (1 - 2 * c1h / z - c2 / z ** 2)))
        incs = [T.TABLE[T.INC + n] for n in range(T.SEMIS)]
        gate("2 table: bands 0 dB at their centres, analysis 200 Hz..6.4 kHz",
             all(abs(v - 1) < 1e-9 for v in peaks) and abs(T.centre(3) - 200) < 1e-6 and abs(T.centre(21) - 6400) < 1e-6)
        gate("2 table: INC 2f/FS each semitone, ATK and REL monotonic",
             all(abs(incs[n] / G.Q - 2 * T.note_hz(n) / FS) < 1e-6 for n in range(T.SEMIS))
             and all(T.TABLE[T.ATK + v] > T.TABLE[T.ATK + v + 1] for v in range(127))
             and all(T.TABLE[T.REL + v] > T.TABLE[T.REL + v + 1] for v in range(127)))

        # 3
        n = FS
        left, right = G.noise(n, 0.5, 11), G.noise(n, 0.5, 12)
        rows, block = {0: knobs(MIX=0)}, 20
        for name in SLOTS:
            if name == "MIX":
                continue
            for value in (0, 127, 37):
                rows[block] = knobs(MIX=0, **{name: value})
                block += 20
        r = G.run(asm, [G.Instance(left, right, rows=rows, split=5)], image=image)
        gate.same("3 MIX 0 is exact passthrough, every knob automated, split 5", r.outputs[0], (left, right))

        # 4
        z = [0] * 6000
        quiet = all(max(map(abs, render(z, **kw)[0] + render(z, **kw)[1])) == 0
                    for kw in ({}, DEAREST, {k: 0 for k in SLOTS}, {k: 127 for k in SLOTS}))
        gate("4 silence in is exact silence out (defaults, dearest, all 0, all 127)", quiet)
        tails = {}
        for rel in (0, 127):
            out = render(G.burst(FS // 2, FS * 7, 0.5), REL=rel)[0]
            last = max(i for i, v in enumerate(out) if v) if any(out) else 0
            tails[rel] = (last - FS // 2) / FS
        gate("4 a burst's tail ends in exact silence: within 0.3 s at REL 0, 5 s at REL 127",
             tails[0] < 0.3 and tails[127] < 5,
             f"(last non-zero sample {tails[0]:.3f} s after the burst at REL 0, {tails[127]:.2f} s at REL 127)")

        # 5
        noisy = []
        for k in (1, 4, 8):
            sine = G.tone(T.centre(3 + 2 * k), 0.5, FS // 2)
            for shft, s in ((0, -3), (64, 0), (86, 1), (127, 3)):
                out = render(sine, NOIS=127, SHFT=shft)[0][FS // 8:]
                x = [v / G.Q for v in out]
                energy = {p: rms(bandpass(x, p)[2000:]) for p in range(T.POSITIONS)}
                top = max(energy, key=energy.get)
                if top != 3 + 2 * k + s:
                    noisy.append(f"k={k} SHFT={shft}: loudest at {top}, want {3 + 2 * k + s}")
        gate("5 a band's sine comes out at position 3 + 2k + SHFT", not noisy, "; ".join(noisy[:3]))

        # 6
        wrong = []
        mod = G.noise(FS, 0.5, 21)
        for note, bend, semis in ((48, 64, 48), (69, 64, 69), (60, 127, 60 + 63 * 3 / 16), (60, 0, 48)):
            want = T.note_hz(semis)
            got = period_hz(render(mod, NOTE=note, BEND=bend, NOIS=0)[0][FS // 4:], want)
            if abs(got / want - 1) > 0.003:
                wrong.append(f"NOTE {note} BEND {bend}: {got:.2f} Hz, want {want:.2f}")
        gate("6 NOTE and BEND play their pitch within 0.3 %", not wrong, "; ".join(wrong))

        # 7
        f = T.centre(11)
        burst = G.tone(f, 0.5, FS // 2) + [0] * (FS // 2)

        def envelope(out, at, width=220):
            return [rms(out[i:i + width]) for i in range(0, len(out) - width, width // 4)][at:]

        def rise_ms(atk):
            out = render(burst, ATK=atk, NOIS=127, REL=0)[0]
            env = envelope(out[:FS // 2], 0)
            steady = max(env)
            return next(i for i, v in enumerate(env) if v >= steady / 2) * 55 / FS * 1000

        def fall(rel, after_ms):
            out = render(burst, REL=rel, NOIS=127)[0]
            steady = rms(out[FS // 4:FS // 2])
            at = FS // 2 + round(after_ms * FS / 1000)
            return db(rms(out[at:at + 441]) / steady)

        fast, slow = rise_ms(0), rise_ms(127)
        gate("7 ATK: half level within 6 ms at 0, over 20 ms at 127", fast < 6 and slow > 20,
             f"({fast:.1f} ms and {slow:.1f} ms)")
        short, long_ = fall(0, 40), fall(127, 150)
        gate("7 REL: -40 dB within 40 ms at 0, within 20 dB 150 ms after at 127", short < -40 and long_ > -20,
             f"({short:.1f} dB and {long_:.1f} dB)")

        # 8
        square = [(G.Q - 1) if (i // 50) % 2 else -G.Q for i in range(FS)]
        after = G.noise(2 * FS, 0.25, 5)
        hard = {**DEAREST, "REL": 0}
        out = render(square + after, **hard)[0]
        calm = render([0] * FS + after, **hard)[0]
        bounded = all(-G.Q <= v < G.Q for v in out)
        lvl, ref = rms(out[FS + FS // 2:]), rms(calm[FS + FS // 2:])
        gate("8 a full-scale square stays bounded and recovers", bounded and abs(db(lvl / ref)) < 1,
             f"(after it {db(lvl):.1f} dBFS, without it {db(ref):.1f})")

        # 9
        a_in, b_in = G.noise(FS // 2, 0.4, 31), G.tone(330, 0.5, FS // 2)
        ka, kb = knobs(), knobs(**DEAREST)
        both = G.run(asm, [G.Instance(a_in, None, knobs=ka), G.Instance(b_in, None, knobs=kb)], image=image)
        alone_a = G.run(asm, [G.Instance(a_in, None, knobs=ka)], image=image).outputs[0]
        alone_b = G.run(asm, [G.Instance(b_in, None, knobs=kb)], image=image).outputs[0]
        gate("9 two instances each render what they render alone",
             both.outputs[0] == alone_a and both.outputs[1] == alone_b)
        v = G.noise(FS, 0.4, 41)
        whole, split = render(v)[0], render(v, split=7)[0]
        gate("9 a trig split every block keeps the level within 0.5 dB",
             abs(db(rms(split[FS // 4:]) / rms(whole[FS // 4:]))) < 0.5,
             f"({db(rms(split[FS // 4:]) / rms(whole[FS // 4:])):+.2f} dB)")
        gate.two_seeds("9 state from two seeds renders the same", asm,
                       [G.Instance(v, None, knobs=knobs(**DEAREST), split=7)], extra=table)

        # 10
        levels = [db(rms(render(v, MIX=m)[0][FS // 4:])) for m in (0, 32, 64, 96, 127)]
        gate("10 MIX steps within 3 dB of their neighbours", all(abs(a - b) < 3 for a, b in zip(levels, levels[1:])),
             "(" + ", ".join(f"{x:.1f}" for x in levels) + " dBFS)")

        # 11
        r = G.run(asm, [G.Instance(G.noise(FS // 2, 0.5, 51), None, knobs=knobs(**DEAREST), split=7)], image=image)
        print(f"[INFO] 11 meter at the dearest setting with a split: {r.meter:.1f} executed instructions a sample; "
              f"{len(asm.words)} words of code, {len(T.TABLE)} of table, {STATE_LAST + 1} of state")
    gate.finish()


if __name__ == "__main__":
    main()
