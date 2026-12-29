"""Run the sequencer tests and render the actual insert in Modwerk's DSP host."""
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "octatrack/tools"))
import dsp_gate as G


def stream(address=0x1000, phase=0):
    return {0x207: 0, **{0x7fb1 + 4*i: address for i in range(16)}, 0x1000: phase | 0xa50000}


def reference(phases, knobs):
    amount, attack, release, rate = knobs
    period = 8192 << rate
    reduction = previous = origin = 0
    for phase in phases:
        at = phase % period
        if at < previous:
            origin = reduction
        previous = at
        percent = at * 100 / period
        if percent < attack:
            target = origin + (amount/100 - origin) * percent/attack
        elif percent < attack + release:
            u = (percent - attack) / release
            target = amount/100 * (1 - u*u*(3 - 2*u))
        else:
            target = 0
        for _ in range(16):
            reduction += max(-1/64, min(1/64, (target - reduction)/16))
            yield round(4000000 * (1 - reduction))


def check():
    G.require_tools(HERE)
    gate = G.Gates("duck")
    with G.workdir("duck-") as tmp:
        work = Path(tmp)
        for test in ("host_test", "panel_test"):
            subprocess.run(["cc", "-std=c11", "-Wall", "-Wextra", "-Werror",
                            str(HERE/(test+".c")), "-o", str(work/test)], check=True)
            subprocess.run([work/test], check=True)
        asm = G.assemble(HERE/"engine.asm", work)
        problems = G.trap_problems(asm)
        gate("Disassembly and signed multipliers", not problems, str(problems))
        # The first left sample of each block carries the synthetic clock.
        # Inspect the right channel, which stays at a constant level.
        phases = [i % 32768 for i in range(0, 65536, 16)]
        left = [v for phase in phases for v in [phase] + [0]*15]
        right = [4000000]*len(left)
        dynamic = asm.image(x=stream(0x80))
        for rate in range(3):
            for attack, release in [(1, 60), (25, 75), (50, 90), (0, 100), (100, 0)]:
                knobs = (80, attack, release, rate)
                inst = G.Instance(left, right, knobs)
                actual = G.run(asm, [inst], image=dynamic).outputs[0][1]
                error = max(abs(a-b) for a,b in zip(actual, reference(phases, knobs)))
                gate(f"RATE {rate} ATK {attack} REL {release} max error", error < 32, str(error))
        # Switch from half to eighth mid-cycle. No pulse until the next
        # eighth boundary. The zero-depth lock must then silence modulation.
        change = G.Instance(left, right, (100, 0, 100, 2),
                            rows={200: (100, 0, 100, 0), 540: (0, 50, 90, 0)})
        level = G.run(asm, [change], image=dynamic).outputs[0][1]
        gate("New grid waits for the next eighth", min(level[220*16:512*16]) == 4000000
             and level[530*16] < 100000)
        gate("AMT zero during a dip", min(level[560*16:]) == 4000000)
        noise = [G.noise(2048, 0.9, seed) for seed in (1, 2)]
        for label, inputs, knobs in [
            ("Stopped", stream(phase=65535), (80, 1, 60, 1)),
            ("No lane", {}, (80, 1, 60, 1)),
            ("Zero amount", stream(), (0, 0, 100, 0)),
        ]:
            got = G.run(asm, [G.Instance(*noise, knobs)], image=asm.image(x=inputs))
            gate.same(label, got.outputs[0], noise)
        loud = G.Instance(*noise, (100, 0, 100, 0))
        result = gate.two_seeds("Dirty state", asm, [loud], x=stream())
        gate("Full attenuation on both channels", all(not any(ch[-256:]) for ch in result.outputs[0]))
        rows = {10: (80, 10, 90, 2), 25: (0, 0, 100, 1), 35: (100, 0, 100, 0)}
        pair = [G.Instance(*noise, (100, 5, 95, 0), rows=rows, core=i) for i in (0, 1)]
        peak = 0
        for phase in (128, 4096):
            baseline = G.run(asm, pair, image=asm.image(x=stream(phase=phase)))
            gate.same("Two cores", baseline.outputs[0], baseline.outputs[1])
            for split in (1, 5, 15):
                test = G.run(asm, pair, image=asm.image(x=stream(phase=phase)), split=split, guard=True)
                gate.same(f"Split {split} at {phase}", test.outputs[0], baseline.outputs[0])
                peak = max(peak, test.meter)
        gate("Peak executed instructions per sample under 100", peak < 100, str(peak))
    gate.finish()


if __name__ == "__main__":
    check()
