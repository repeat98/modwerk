"""Assemble the independent FM DSP voice and transport its controls through dsp_host."""
import math
import sys

import numpy as np
from reference import HERE, SDK

sys.path.insert(0, str(SDK / "octatrack/tools"))
import dsp_gate as G


def packet(block):
    assert 0 <= block.ratio <= 4096 and 0 <= block.feedback <= 65535
    # Leave words 0 and 2 for the eventual source dispatcher's signature.
    if not any(block.notes):
        return [0]*32
    assert block.ratio > 0 and len(block.notes) == 4
    assert not block.mono or not any(block.notes[1:])
    words = [0, block.ratio | block.mono << 15, 0, block.feedback]
    for note in block.notes:
        if note is None:
            words.extend([0]*4)
            continue
        assert 0 < note.inc <= 0x73000000 and 0 <= note.gain <= 32768
        assert -32768 <= note.step <= 32767
        words.extend([note.inc >> 16 | note.reset << 15, note.inc & 65535,
                      note.gain, note.step & 65535])
    assert len(words) == 20
    return words + [0]*12


def assemble(tmp):
    samples = [round(16384 * math.sin(i*math.tau/256)) for i in range(257)]
    # One page of samples and one of scaled first differences. A Q16
    # fraction then interpolates in a single DSP fractional MAC.
    slopes = [(b-a) << 7 for a, b in zip(samples, samples[1:])]
    table = [x & 0xffffff for x in samples[:-1] + slopes]
    asm = G.assemble(HERE / "voice.asm", tmp, replace={"@SINE@": "$3000"})
    problems = G.trap_problems(asm)
    assert not problems, problems
    print(f"{len(asm.words)} code + {len(table)} table words", flush=True)
    return asm, asm.image(extra=[(G.P, 0x3000, table)])


def instance(blocks, core=0):
    data = [v for block in blocks for v in packet(block)]
    return G.Instance(data[::2], data[1::2], knobs=[0]*12, core=core)


def measure(asm, image, instances, dirty=0x5a5a):
    result = G.run(asm, instances, image=image, dirty=dirty, guard=True,
                   extra=("-audio", 0), timeout=120)
    assert not any(result.stray + result.clobbers), result.stdout[-1500:]
    return result


def run(asm, image, blocks):
    result = measure(asm, image, [instance(blocks)])
    left, right = result.outputs[0]
    assert left == right
    return np.array(left), result
