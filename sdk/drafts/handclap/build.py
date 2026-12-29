"""Generate original filtered noise on the host, then build using the SDK C loader."""
from pathlib import Path
import json
import math
import random
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / 'sdk/runtime/loader/build.py').is_file())


def texture(index):
    rng = random.Random(9876)
    tone = (index & 3) / 3
    body = 1.1 if index & 4 else .28
    radius = .986 if index & 8 else .938
    air = .29 if index & 16 else .055
    theta = math.tau * 1150 / 44100
    a, b = radius * math.cos(theta), radius * math.sin(theta)
    gain = math.sqrt(1 - radius**2)
    low = x = y = prev = 0.
    for i in range(1152):
        noise = rng.uniform(-1, 1)
        low += (.14 + tone*.68) * (noise-low)
        x, y = a*x - b*y + gain*low, b*x + a*y
        signal = .65*low + body*x + air*(noise-prev)
        if i >= 128:
            yield round(126*math.tanh(signal))
        prev = noise


def generate(path):
    controls = json.loads((HERE / 'octamod.module.json').read_text())['controls']
    with path.open('w') as f:
        print('#include <stdint.h>', file=f)
        for header in ('modwerk_events', 'modwerk_page'):
            print(f'#include "{ROOT}/sdk/machines/octatrack/include/{header}.h"', file=f)
        for key, typ in [('default','uint8_t'), ('name','char *const'), ('count','uint8_t')]:
            print(f'static const {typ} hc_{key}[] = {{' +
                  ','.join(json.dumps(c[key]) for c in controls) + '};', file=f)
        print('static const int8_t bank[32][1024] = {', file=f)
        for i in range(32):
            print('{' + ','.join(map(str, texture(i))) + '},', file=f)
        print('};', file=f)
        print('static const uint16_t loss[128] = {' +
              ','.join(str(round(65536*(1-math.exp(-16/(44100*(.018+.19*(d/127)**2))))))
                       for d in range(128)) + '};', file=f)
        print(f'#include "{HERE}/machine.c"', file=f)


def build(out):
    runtime = json.loads((HERE / 'runtime.json').read_text())
    flags = []
    for row in runtime['subscribe'] + runtime['contribute']:
        flags.extend(['--subscribe', '%s:%s:%d' % (row.get('event', row.get('to')),
                      row.get('fn', row.get('data')), row['order'])])
    with tempfile.TemporaryDirectory() as work:
        source = Path(work) / 'voice.c'
        generate(source)
        subprocess.run([sys.executable, '-B', ROOT / 'sdk/runtime/loader/build.py',
                        source, *flags, '--name', 'HANDCLAP', '-o', out / 'handclap.mwrm'], check=True)


if __name__ == '__main__':
    build(Path(sys.argv[1]))
