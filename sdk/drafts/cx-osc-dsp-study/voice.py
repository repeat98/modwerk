"""Exercise the prototype in the repository's DSP56300 interpreter."""
import math
import sys
from pathlib import Path
from dataclasses import dataclass

import numpy as np
from coldfire import phase

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "octatrack/tools"))
import dsp_gate as G


@dataclass(frozen=True)
class Frame:
    ci: int = 10000000
    mi: int = 10000000
    index: int = 0
    fb: int = 0
    fold: int = 0
    mix: int = 0
    pwm: int = 16384
    car: int = 0
    mod: int = 0
    sym: int = 64
    gain: int = 32768
    reset: bool = True

    def packet(self):
        assert 0 <= self.fb <= 127 and 0 <= self.car <= 127 and 0 <= self.mod <= 127
        assert 0 <= self.index <= 127 * 2628 and 0 <= self.gain <= 32768
        assert 0 <= self.sym <= 127 and max(self.pwm, self.mix, self.fold) <= 127 << 8
        flags = self.index >> 16 | self.fb << 3 | self.reset << 10
        words = [self.ci >> 16, self.ci & 65535, self.mi >> 16, self.mi & 65535,
                 self.index & 65535, flags, self.fold, self.mix, self.pwm,
                 self.car | self.mod << 7, self.sym, self.gain]
        assert all(0 <= v < 65536 for v in words)
        return [0]*8 + words + [0]*12


def assemble(tmp):
    base = 0x3000  # The sine routine ORs a nine-bit index into this aligned address.
    samples = [round(16384 * math.sin(i*math.tau/256)) for i in range(257)]
    table = [x for a, b in zip(samples, samples[1:]) for x in (a, b-a)]
    addresses = {"@SINE@": f"${base:x}", "@WEIGHT@": f"${base+len(table):x}"}
    table.extend(((i*1057021 >> 19)*33026 >> 7) << 8 for i in range(64))
    addresses["@START@"] = f"${base+len(table):x}"
    table.extend(x for i in range(128) for x in (phase(i) >> 8, (phase(i) & 255) << 16))
    asm = G.assemble(HERE / "voice.asm", tmp, replace=addresses)
    problems = G.trap_problems(asm)
    assert not problems, problems
    print(f"{len(asm.words)} code + {len(table)} table words")
    return asm, asm.image(extra=[(G.P, base, [x & 0xffffff for x in table])])


def instance(frames, core=0):
    data = [v for f in frames for v in f.packet()]
    return G.Instance(data[::2], data[1::2], knobs=[0]*12, core=core)


def measure(asm, image, instances, dirty=0x5a5a):
    result = G.run(asm, instances, image=image, dirty=dirty, guard=True,
                   extra=("-audio", 0), timeout=120)
    assert not any(result.stray + result.clobbers), result.stdout[-1500:]
    return result


def run(asm, image, frames):
    result = measure(asm, image, [instance(frames)])
    left, right = result.outputs[0]
    assert left == right
    return np.array(left), result
