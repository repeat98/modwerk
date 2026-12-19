#!/usr/bin/env python3
"""Host-side gates for the pinned Octabam SHATTER DSP port.

Run with python3 -B verify.py. Uses a synthetic image and dsp_host; it does not
prove the composed image, panel, sound on an Octatrack, or hardware timing.
"""
import math
import pathlib
import sys
import ast

HERE = pathlib.Path(__file__).resolve().parent
for base in HERE.parents:
    tools = base / "sdk/octatrack/tools"
    if (tools / "dsp_gate.py").is_file():
        sys.path.insert(0, str(tools))
        sys.path.insert(0, str(base / "sdk/octabam/tools"))
        sys.path.insert(0, str(HERE))
        break
else:
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found")

import dsp_gate as G
from runpy import run_path

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
SOURCE = HERE / "upstream/shatter.asm"
Q = 1 << 23
RAIL = Q - 1
N = 16 * 96
KNOBS = [p.default or 0 for p in MOD.params]


def params(**values):
    row = list(KNOBS)
    for name, value in values.items():
        row[MOD.knob_map()[name]] = value
    return row


def main():
    G.require_tools(HERE)
    gate = G.Gates("SHATTER pinned Octabam port")
    with G.workdir("shatter-verify-") as tmp:
        work = pathlib.Path(tmp)
        original = SOURCE.read_text()
        emitted = MOD.dsp.source_for("A", original).replace("$fab1e0", "$3000")
        asm = G.assemble(emitted, work, name="shatter")
        table_record = [(G.P, 0x3000, MOD.dsp.ptable)]
        image = asm.image(extra=table_record, name="shatter.mem")

        decoded, listed = G.disassemble(asm), G.listing(asm)
        unsigned = [line for line in decoded if line.mnemonic in ("mpysu", "macsu")]
        safe_unsigned = [line for line in unsigned if line.mnemonic == "mpysu" and
                         line.operands == "x0,x0,b"]
        products = [line for line in decoded if line.mnemonic.startswith(("mpy", "mac"))]
        signed_fold = [line for line in products if line.mnemonic == "mpy" and
                       line.operands == "y0,x0,a"]
        signed = [line for line in products if line.mnemonic not in ("mpysu", "macsu")
                  and ",".join(line.operands.split(",")[:2]) not in ("x0,y1", "y0,x0", "x0,x0")]
        mismatches = [f"P:{line.addr:04x} {listed[line.addr].mnemonic} != {line.mnemonic}"
                      for line in decoded if line.addr in listed
                      and listed[line.addr].mnemonic != line.mnemonic
                      and line not in safe_unsigned]
        reps = [line for line in decoded if line.mnemonic == "rep"]
        gate("DSP decode matches source; fold table uses signed multiplies",
             not mismatches and not unsigned and len(signed_fold) == 4 and not signed and not reps,
             f"unsigned={[(x.mnemonic, x.operands) for x in unsigned]}, "
             f"fold signed={len(signed_fold)}, signed={[(x.mnemonic, x.operands) for x in signed]}, "
             + "; ".join(mismatches + [f"unexpected unsigned {x.mnemonic} {x.operands}" for x in unsigned
                                      if x not in safe_unsigned] +
                       [f"unexpected signed form {x.mnemonic} {x.operands}" for x in signed] +
                       [f"REP at P:{x.addr:04x}" for x in reps]))
        offsets = G.state_offsets(original)
        gate("DSP state stays inside module instance block",
             not offsets or offsets[-1] < 0x20,
             f"highest X:(r7+${offsets[-1]:02x})" if offsets else "no r7 state")
        limiter = run_path(str(HERE / "upstream/tools/remix/peak_limiter.py"))
        source_tree = ast.parse((HERE / "upstream/manifest.py").read_text())
        fold_assignment = next(node for node in source_tree.body
                               if isinstance(node, ast.Assign)
                               and any(isinstance(target, ast.Name) and target.id == "FOLD_GAIN"
                                       for target in node.targets))
        native_values = {"math": math}
        exec(compile(ast.Module(body=[fold_assignment], type_ignores=[]),
                     "upstream/manifest.py", "exec"), native_values)
        expected_a = original.replace("; LIMIT_THRESHOLD",
            limiter["source"]("shpk", 0x19, 0xd, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, knob=0xd)["; LIMIT_THRESHOLD"])
        for marker, text in limiter["source"]("shpk", 0x19, 0xd, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e,
                                               knob=0xd).items():
            expected_a = expected_a.replace(marker, text)
        expected_a = expected_a.replace("        mpy     y0,y1,a",
                                        "        move    y1,x0                    ; Keep FOLD_GAIN signed\n"
                                        "        mpy     y0,x0,a")
        expected_a = expected_a.replace("$fab1e0", "$3000")
        gate("Modwerk DSP source and FOLD table match pinned Octabam manifest",
             emitted == expected_a and MOD.dsp.ptable == native_values["FOLD_GAIN"]
             and len(MOD.dsp.ptable) == 128)

        if len(sys.argv) >= 4 and sys.argv[1] == "--fx-audit":
            settings = dict(MOD.dear)
            for value in sys.argv[4:]:
                name, raw = value.split("=", 1)
                settings[name] = int(raw)
            G.render_fx_audit(asm, sys.argv[2], sys.argv[3], params(**settings), image=image)
            return

        x = G.noise(N, 0.65, 101)
        xr = G.noise(N, 0.65, 202)
        defaults = tuple(KNOBS)
        rows = {0: defaults}
        block = 1
        for slot in range(10):
            for value in (0, 64, 127):
                row = list(defaults)
                row[slot] = value
                rows[block] = tuple(row)
                block += 1
        inst = G.Instance(x, xr, rows=rows)

        a = G.run(asm, [inst], image=image, tag="normal")
        b = G.run(asm, [inst], image=image, tag="repeat")
        gate.same("deterministic stereo output across knob sweep", a.outputs[0], b.outputs[0])
        gate("knob sweep stays finite and DSP host completes", a.returncode == 0)
        gate.two_seeds("initialization clears every state word before use", asm, [inst],
                       extra=table_record)

        ramp = [((i % 200) - 100) * (1 << 16) for i in range(N)]
        dry, = G.run(asm, [G.Instance(ramp, ramp, knobs=params(MIX=0, LIM=0))], image=image,
                     tag="dry").outputs
        gate("MIX 0 with LIM 0 is bit-exact stereo dry", dry == (ramp, ramp))

        silence = [0] * N
        quiet, = G.run(asm, [G.Instance(silence, silence,
            knobs=params(DRV=127, FOLD=80, CLIP=60, CRSH=40, FDBK=100, MIX=127))],
            image=image, tag="silence").outputs
        gate("silence does not self-oscillate at high drive and feedback",
             max(map(abs, quiet[0] + quiet[1]), default=0) < (1 << 12))

        tone = G.tone(440, 0.85, N)
        plain, = G.run(asm, [G.Instance(tone, tone, knobs=params(MIX=127, LIM=0))], image=image,
                       tag="lim-off").outputs
        limited, = G.run(asm, [G.Instance(tone, tone,
            knobs=params(DRV=127, FOLD=127, CLIP=100, CRSH=100, FDBK=80,
                         MIX=127, MODE=2, TONE=100, RATE=100, LIM=100))],
            image=image, tag="lim-on").outputs
        gate("CHAOS and LIM produce non-silent output", any(limited[0] + limited[1]))
        gate("LIM reduces full-chain peak", max(map(abs, limited[0] + limited[1])) <
             max(map(abs, plain[0] + plain[1])))
        gate("limiter output remains within 24-bit rails",
             max(map(abs, limited[0] + limited[1])) <= RAIL)
        pair = G.run(asm, [G.Instance(tone, tone, knobs=params(MIX=127, LIM=0)),
                           G.Instance(tone, tone, knobs=params(DRV=80, FOLD=64,
                                                              CLIP=80, CRSH=90, FDBK=64,
                                                              MODE=1, MIX=127, LIM=0))],
                     image=image, tag="pair").outputs
        gate("two independent instances both emit audio",
             all(any(ch) for instance in pair for ch in instance))
        print(f"[INFO] cycle meter: {a.meter} instructions/sample at defaults")
        print(f"[INFO] dsp_gate provenance: {G.provenance(HERE)}")
    gate.finish()


if __name__ == "__main__":
    main()
