"""Run both engines through the same 16-frame Analog BD DSP host."""
from pathlib import Path
import math
import os
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
SDK = HERE.parents[1]
MODULE = SDK / 'octatrack/modules/analog-bassdrum'
sys.path[:0] = [str(MODULE), str(SDK / 'octatrack/tools'), str(SDK / 'octabam/tools/harness')]
import dsp909 as nine
import dsp808 as eight
import dsp_gate as gate
import bd909 as host

RATE = 44100
Q = 1 << 23
DEFAULT = (64, 80, 80, 64, 64, 0, 1, 0, 64, 64, 64, 127)


def patch(model=909, **params):
    names = 'pitch decay tune attack depth sat model fixed accent low high lpf'.split()
    assert model in (808, 909)
    values = list(DEFAULT)
    values[6] = int(model == 909)
    for key, value in params.items():
        assert 0 <= value <= 127
        values[names.index(key)] = value
    return tuple(values)


def sequence(length, events, initial=DEFAULT):
    """External sample times. Parameters change at the beginning of the event block."""
    events = list(events)
    by_block = {sample // 16: (k, sample % 16) for sample, k in events}
    assert len(by_block) == len(events) and all(0 <= i < length for i, _ in events)
    k = events[0][1] if events else initial
    blocks = []
    for b in range((length + 15) // 16):
        k, offset = by_block.get(b, (k, -1))
        blocks.append((*k, offset))
    return blocks


def current():
    layout = nine.default_layout(0x2840)
    other = eight.layout(0x3200)
    data = nine.data_lines(layout) + eight.data_lines(other)
    source = (nine.source(layout, shared_desk=True) + '\n' +
              eight.source(other, layout, shared_desk=True) + '\n' +
              nine.shared_desk_source(layout))
    return source, data


class Bench:
    def __init__(self, path):
        self.work = Path(path)
        # Reuse the repository's dedicated source host, including its instruction counter.
        host.V = Path(os.environ['DSP_VENDOR']) if 'DSP_VENDOR' in os.environ else gate.tool('dsp_asm').parents[3]
        host.OUT = self.work
        self.host = host.HOST = self.work / 'bd909_host'
        host.build_host()
        self.engines = {}

    def add(self, name, engine):
        source, data = engine()
        asm = gate.assemble(source, self.work, name=name)
        problems = gate.trap_problems(asm, forms=None)
        assert not problems, problems
        file = self.work / f'{name}.data'
        file.write_text(data)
        self.engines[name] = (asm, file)
        size = sum(len(row.split()) - 2 for row in data.splitlines())
        print(f'{name}: {len(asm.words)} P, {size} X table words', flush=True)

    def render(self, name, blocks, *, seed=0):
        asm, data = self.engines[name]
        model = blocks[0][6]
        assert all(len(k) == 13 and k[6] == model and -1 <= k[12] < 16 for k in blocks)
        prefix = 'zq' if model else 'zv'
        script, out, meter = [self.work / n for n in ('input', 'out', 'meter')]
        script.write_text(''.join(' '.join(map(str, row)) + '\n' for row in blocks))
        if seed:
            dirty = self.work / 'dirty'
            dirty.write_text(data.read_text() + 'X 200 ' + (f'{seed:x} ' * 64) + '\n')
            data = dirty
        subprocess.run([self.host, '-code', asm.blob, '-org', f'{asm.org:x}',
                        '-entry', f"{asm.syms[prefix+'01']:x}", '-init', f"{asm.syms[prefix+'02']:x}",
                        '-data', data, '-script', script, '-out', out, '-meter', meter], stdout=subprocess.PIPE,
                       check=True, timeout=120)
        stereo = np.fromfile(out, dtype='<i4').reshape(-1, 2)
        assert len(stereo) == 16 * len(blocks) and np.array_equal(*stereo.T)
        return stereo[:, 0] / Q, np.loadtxt(meter, ndmin=1) / 16


def rms(x):
    return float(np.mean(np.square(x)) ** .5)


def db(ratio):
    return 20 * math.log10(max(1e-12, ratio))
