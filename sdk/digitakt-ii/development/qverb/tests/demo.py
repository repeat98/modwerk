# SPDX-License-Identifier: MIT
"""Same synthetic phrase dry, then through three programs. No instrument audio."""
import array
import math
from pathlib import Path
import random
import sys
import tempfile
import wave

from host import Block, bank, build, params, voice

RATE = 48000


def phrase():
    samples = [0.0] * (4 * RATE)
    rng = random.Random(29)
    for start, note in [(0, 110), (0.25, 220), (0.375, 330), (0.875, 440), (1.25, 277.18)]:
        for i in range(RATE):
            t = i/RATE
            x = math.tau * note*t
            samples[int(start*RATE)+i] += (math.sin(x) + 0.42*math.sin(2.004*x) +
                0.25*math.sin(3*x)*math.exp(-32*t)) * 0.23 * math.exp(-10*t) * min(1, i/28)
    for start in [0.5, 1.5]:
        prev = 0
        for i in range(RATE//2):
            t = i/RATE
            noise = rng.uniform(-1, 1)
            samples[int(start*RATE)+i] += (0.24*(noise-prev)*math.exp(-23*t) +
                0.27*math.sin(math.tau*189*t)*math.exp(-26*t))
            prev = noise
    return samples


def demo(output):
    dry = phrase()
    audio = array.array("h")
    with tempfile.TemporaryDirectory() as tmp:
        lib = build(Path(tmp))
        for p in (None, 10, 15, 19):
            if p is not None:
                row = params(bank.IDS.index(p))
                state = voice(lib, row)
                for _ in range(8):
                    lib.fx_qverb(Block(), state, row)
            wet = []
            for n in range(0, len(dry), 32):
                data = dry[n:n+32]
                bus = Block(*(data+data))
                if p is not None:
                    lib.fx_qverb(bus, state, row)
                wet.extend(zip(bus[:32], bus[32:]))
            energy = sum(x*x for lr in wet for x in lr)
            gain = 0.0 if p is None else min(2, 0.88 * math.sqrt(2*sum(x*x for x in dry) / energy))
            rendered = [round(23000*(d+gain*x)*min(1,(len(dry)-i)/4800))
                        for i,(d,pair) in enumerate(zip(dry,wet)) for x in pair]
            assert max(map(abs, rendered)) < 32767
            print(p, "wet return gain", round(gain, 3), "peak", max(map(abs, rendered)))
            audio.extend(rendered)
    if sys.byteorder == "big":
        audio.byteswap()
    with wave.open(str(output), "wb") as file:
        file.setparams((2, 2, RATE, 0, "NONE", "NONE"))
        file.writeframes(audio.tobytes())


if __name__ == "__main__":
    demo(sys.argv[1])
