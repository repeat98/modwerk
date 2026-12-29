"""Run the sequencer tests and render the actual insert in Modwerk's DSP host."""
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / "octatrack/tools"))
import dsp_gate as G


def stream(address=0x1000, phase=0):
    return {0x207: 0, **{0x7fb1 + 4*i: address for i in range(16)}, 0x1000: phase | 0xa50000}


def reference(phases, knobs):
    amount, hold, release, rate = knobs
    period = 8192 << rate
    reduction = 0
    previous = period
    for phase in phases:
        at = phase % period
        percent = at * 100 / period
        if percent < hold:
            target = amount/100
            if at < previous:
                reduction = target
        elif percent < hold + release:
            u = (percent - hold) / release
            target = amount/100 * (1 - u*u*(3 - 2*u))
        else:
            target = 0
        previous = at
        if percent > 95 and hold + release:
            u = min(1, (percent-95)/4)
            target += (amount/100-target)*u*u*(3-2*u)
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
        from key_test import check_key
        check_key(G, gate, HERE, work, asm, stream)
        # The first left sample of each block carries the synthetic clock.
        # Inspect the right channel, which stays at a constant level.
        phases = [i % 32768 for i in range(0, 65536, 16)]
        left = [v for phase in phases for v in [phase] + [0]*15]
        right = [4000000]*len(left)
        dynamic = asm.image(x=stream(0x80))
        for rate in range(3):
            for hold, release in [(1, 60), (25, 75), (50, 90), (0, 100), (100, 0)]:
                knobs = (80, hold, release, rate)
                inst = G.Instance(left, right, knobs)
                actual = G.run(asm, [inst], image=dynamic).outputs[0][1]
                error = max(abs(a-b) for a,b in zip(actual, reference(phases, knobs)))
                gate(f"RATE {rate} HOLD {hold} REL {release} max error", error < 32, str(error))
        for rate in range(3):
            pulse = 8192 << rate
            for rel in (60, 100):
                inst = G.Instance(left, right, (100, 25, rel, rate))
                out = G.run(asm, [inst], image=dynamic).outputs[0][1]
                end = out[pulse*96//100:pulse]
                gate(f"Smooth approach RATE {rate} REL {rel}",
                     end[0] > 500000 and max(abs(a-b) for a,b in zip(end,end[1:])) < 50000
                     and end[-1] < 1000 and not any(out[pulse:pulse+pulse//4]), str(end[-1]))
        for bpm in (120, 180, 240):
            blocks = round(44100*30/bpm/16)
            clock = [round(i*8192/blocks) for i in range(blocks+1)]
            carrier = [v for phase in clock for v in [phase]+[0]*15]
            inst = G.Instance(carrier, [4000000]*len(carrier), (100, 25, 60, 0))
            out = G.run(asm, [inst], image=dynamic).outputs[0][1]
            gate(f"Downbeat at {bpm} BPM, eighth note", abs(out[-17]) < 10000
                 and not any(out[-16:]), str(out[-17]))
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
            ("Zero times", stream(phase=8100), (100, 0, 0, 0)),
            ("Zero amount", stream(), (0, 0, 100, 0)),
        ]:
            got = G.run(asm, [G.Instance(*noise, knobs)], image=asm.image(x=inputs))
            gate.same(label, got.outputs[0], noise)
        for phase in (0, 2048, 4095, 8192):
            held = G.Instance(*noise, (100, 50, 25, 0))
            out = G.run(asm, [held], image=asm.image(x=stream(phase=phase))).outputs[0]
            gate(f"Silent from first sample at {phase}", all(not any(ch) for ch in out))
        for name, initial in [('AMT', (0, 100, 0, 1)), ('HOLD', (100, 0, 0, 1))]:
            edit = G.Instance([4000000]*1024, knobs=initial, rows={16: (100, 100, 0, 1)})
            samples = G.run(asm, [edit], image=asm.image(x=stream(phase=4096))).outputs[0][0]
            gate(f"Smooth {name} edit inside HOLD", samples[255] == 4000000
                 and samples[256] < samples[255] and samples[-1] == 0
                 and max(abs(a-b) for a,b in zip(samples,samples[1:])) <= 62501)
        loud = G.Instance(*noise, (100, 0, 100, 0))
        result = gate.two_seeds("Dirty state", asm, [loud], x=stream())
        gate("Full attenuation on both channels", all(not any(ch[-256:]) for ch in result.outputs[0]))
        rows = {10: (80, 10, 90, 2), 25: (0, 0, 100, 1), 35: (100, 0, 100, 0)}
        pair = [G.Instance(*noise, (100, 5, 95, 0), rows=rows, core=i) for i in (0, 1)]
        peak = 0
        for phase in (128, 4096, 31900):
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
