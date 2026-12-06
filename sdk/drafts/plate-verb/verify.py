#!/usr/bin/env python3
"""Plate Verb's render gate: engine.asm assembled and run in dsp_host, held to what it must do.

    python3 -B verify.py                              (needs the DSP tools; a few minutes)
    python3 -B verify.py --fx-audit PLAN RENDERS      (renders npm run fx:audit -- plan PLAN at the dearest
                                                       setting into RENDERS, for npm run fx:audit -- check)

No firmware is read: the harness is sdk/octatrack/tools/dsp_gate.py, a synthetic image and dsp_host. Knobs
arrive as value << 16. There is no sample-for-sample reference model: the gates below hold behaviour.
What this cannot see: the composed image, the real dispatcher, the panel and the sound on a unit.
"""
import math
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent


def _library():
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base / "sdk/octatrack/tools"
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


sys.path.insert(0, str(_library()))
import dsp_gate as G  # noqa: E402

SOURCE = HERE / "engine.asm"
STATE_LAST = 0x3f
RING = 15870
KNOBS = ("SIZE", "DECAY", "DAMP", "PRE", "GATE", "MIX", "MODE")
DEFAULTS = (90, 96, 30, 8, 0, 40, 1)
DEAREST = (127, 127, 127, 127, 127, 127, 2)
MODES = {"ROOM": (64, 60, 50, 0, 0, 127, 0), "PLATE": (90, 96, 30, 8, 0, 127, 1), "HALL": (110, 96, 60, 24, 0, 127, 2)}
LEAD = [0] * 4096          # the first 128 calls clear the ring and pass the dry signal


def rms_db(s):
    return 10 * math.log10(max(1e-30, sum(v * v for v in s) / max(1, len(s)) / G.Q ** 2))


def t60(left, start, window=2205):
    levels = [rms_db(left[i:i + window]) for i in range(start, len(left) - window, window)]
    top = max(levels)
    return next((k * window / G.FS for k, v in enumerate(levels) if v < top - 60), None)


def rows_over_ranges():
    """Every knob over its range, MODE through all three, then the dearest setting and back."""
    rows, block = {0: DEFAULTS}, 300
    for slot, top in enumerate((127, 127, 127, 127, 127, 127, 2)):
        for value in (0, top, DEFAULTS[slot]):
            row = list(DEFAULTS)
            row[slot] = value
            rows[block] = tuple(row)
            block += 40
    rows[block], rows[block + 1] = DEAREST, DEFAULTS
    rows[block + 60] = DEAREST
    return rows


def main():
    G.require_tools(HERE)
    gate = G.Gates("plate-verb")
    with G.workdir("plate-verb-verify-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work)
        if "--fx-audit" in sys.argv:
            plan, renders = sys.argv[sys.argv.index("--fx-audit") + 1:][:2]
            for path in G.render_fx_audit(asm, plan, renders, DEAREST):
                print(path.name, flush=True)
            return

        # 1. the source
        made = subprocess.run([sys.executable, "-B", str(HERE / "generate.py"), "--check"], capture_output=True, text=True)
        gate("1 engine.asm is what generate.py writes", made.returncode == 0, made.stderr.strip())
        problems = G.trap_problems(asm, forms=("x0,y1", "y0,x0"))
        gate("1 decodes as written: signed mpy/mac, no rep, no mpysu/macsu", not problems, "; ".join(problems[:4]))
        offsets = G.state_offsets(SOURCE.read_text())
        gate(f"1 state inside X:(r7+$00..${STATE_LAST:02x})", offsets and offsets[-1] <= STATE_LAST,
             f"(highest ${offsets[-1]:02x})")

        n = 16 * 2000
        nl, nr = LEAD + G.noise(n, 0.7, 1), LEAD + G.noise(n, 0.7, 2)
        rows = rows_over_ranges()

        # 2. MIX 0 is the exact dry signal, whatever else moves
        dry_rows = {b: v[:5] + (0,) + v[6:] for b, v in rows.items()}
        (l, r), = G.run(asm, [G.Instance(nl, nr, rows=dry_rows)], split=5).outputs
        gate("2 MIX 0 is bit-exact dry under knob automation and a trig split every block", (l, r) == (nl, nr))

        # 3. the ring: no write outside its 15,870 words, the slot's last 514 untouched
        res = G.run(asm, [G.Instance(nl, nr, rows=rows), G.Instance(nr, nl, knobs=DEAREST)], guard=RING)
        gate(f"3 no write past the {RING}-word ring under automation and at the dearest setting",
             not any(res.stray) and not any(res.clobbers), f"stray {res.stray}, clobbers {res.clobbers}")
        res_b = G.run(asm, [G.Instance(nl, nr, rows=rows)], guard=RING - 1, check=False)
        gate("3 the guard sees the ring's last word (control: a guard one word short flags it)", any(res_b.stray) or any(res_b.clobbers) or res_b.returncode)

        # 4. nothing read before it is written; instances are independent
        gate.two_seeds("4 the same output from state filled with two seeds", asm,
                       [G.Instance(nl, nr, rows=rows), G.Instance(nr, nl, knobs=DEAREST)])
        # dsp_gate's image hands every instance Y:$4000; give the second its own 16K slot, as stock does.
        slots = {0x256: 0x4000, 0x258: 0x8000}   # FX2 instances 0 and 1 (dsp_host: alloc 1 + 2k)
        both = G.run(asm, [G.Instance(nl, nr, knobs=DEFAULTS), G.Instance(nr, nl, knobs=DEAREST)],
                     image=asm.image(x=slots, name="plate-verb.slots.mem")).outputs
        alone = G.run(asm, [G.Instance(nl, nr, knobs=DEFAULTS)]).outputs[0]
        gate("4 an instance beside another renders as it does alone", both[0] == alone)

        # 5. silence, and tails that end
        z = [0] * (n + len(LEAD))
        for knobs in (DEFAULTS, DEAREST, (0,) * 7):
            (l, r), = G.run(asm, [G.Instance(z, z, knobs=knobs)], tag="zero").outputs
            gate(f"5 silence in, silence out at {dict(zip(KNOBS, knobs))}", not any(l + r))
        m = G.FS * 6
        x = LEAD + G.burst(4410, m)
        times = {}
        for name, knobs in MODES.items():
            (l, r), = G.run(asm, [G.Instance(x, x, knobs=knobs)], tag=name).outputs
            times[name] = t60(l, len(LEAD) + 4410)
            tail = max(abs(v) for v in l[-G.FS // 2:] + r[-G.FS // 2:])
            gate(f"5 {name}: the tail falls 60 dB ({times[name]} s) and ends under -100 dBFS",
                 times[name] is not None and tail < G.Q * 1e-5, f"(last 0.5 s peak {tail} LSB)")
        gate("5 ROOM rings shorter than PLATE, PLATE shorter than HALL",
             None not in times.values() and times["ROOM"] < times["PLATE"] < times["HALL"], str(times))
        (l, r), = G.run(asm, [G.Instance(x, x, knobs=DEAREST[:4] + (0, 127, 2))], tag="long").outputs
        early, late = rms_db(l[G.FS:2 * G.FS]), rms_db(l[-G.FS:])
        gate("5 the longest setting still decays (no runaway)", late < early - 6, f"({early:.1f} -> {late:.1f} dB)")

        # 6. the gate
        (l, r), = G.run(asm, [G.Instance(x, x, knobs=(90, 110, 30, 8, 40, 127, 1))], tag="gate").outputs
        shut = len(LEAD) + 4410 + 40 * 256 + G.FS
        gate("6 GATE 40: the wet is exactly silent a second after hold and release", not any(l[shut:] + r[shut:]))
        g40 = (90, 110, 30, 8, 40, 127, 1)
        open_at = shut // 16 + 1
        (l2, r2), = G.run(asm, [G.Instance(x, x, rows={0: g40, open_at: g40[:4] + (0,) + g40[5:]})], tag="gate2").outputs
        (l3, r3), = G.run(asm, [G.Instance(x, x, knobs=g40[:4] + (0,) + g40[5:])], tag="gate3").outputs
        after = slice(open_at * 16, open_at * 16 + G.FS // 2)
        print(f"[INFO] after reopening: peak {max(map(abs, l2[after] + r2[after]))} LSB, ungated {max(map(abs, l3[after]))} LSB")
        gate("6 GATE 40: the shut gate emptied the tank (turning GATE to 0 then reopens onto the truncation floor, "
             "under -100 dBFS; ungated, the same window rings over 40 dB louder)",
             max(map(abs, l2[after] + r2[after])) < 128 and max(map(abs, l3[after])) > 128 * 100)

        # 7. level
        nz = LEAD + G.noise(G.FS * 3, 0.5, 5)
        (l, r), = G.run(asm, [G.Instance(nz, G.noise(len(nz), 0.5, 6), knobs=MODES["PLATE"])], tag="lvl").outputs
        clipped = sum(1 for v in l + r if abs(v) >= G.Q - 1)
        gate("7 PLATE full wet on -6 dBFS noise does not clip", clipped == 0, f"({clipped} samples on the limit)")

        meter = G.run(asm, [G.Instance(nl, nr, rows=rows)], split=5).meter
        print(f"[INFO] cycle meter: {meter} instructions a sample (worst block, automation, trig split every block)")
        print(f"[INFO] decay times to -60 dB: {times}")
        print(f"[INFO] dsp_gate.py {G.provenance(HERE)['dsp_gate.py']}")
    gate.finish()


if __name__ == "__main__":
    main()
