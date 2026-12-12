#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Write src/dr_tables.h: SY DRILL's per-knob coefficients.

Run from the module folder: python3 tools/gen_tables.py. Every number here is this
module's own; no instrument's tables, samples or code."""
import math, os

RATE = 48000
BLOCK = 32
TB = BLOCK / RATE


def q31(x):
    return max(-2**31, min(2**31 - 1, round(x * 2**31)))


def dec_k(k):
    """DEC: the impact train's fall a block. 0: 40 ms, 126: 6 s, 127: held."""
    if k >= 127:
        return 2**31 - 1
    tau = 0.040 * (150.0 ** (k / 126))
    return q31(math.exp(-TB / tau))


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, '..', 'src', 'dr_tables.h')
    lines = [
        '/* SPDX-License-Identifier: GPL-3.0-or-later */',
        '/* Written by tools/gen_tables.py: do not edit. */',
        '#ifndef DR_TABLES_H',
        '#define DR_TABLES_H',
        '#include <stdint.h>',
        '',
        '/* DEC: the impact train\'s level kept a block (Q31), 40 ms at 0 to 6 s at 126, held at 127 */',
        'static const int32_t dr_dec_k[128] = {',
    ]
    vals = [dec_k(k) for k in range(128)]
    for i in range(0, 128, 8):
        lines.append('    ' + ', '.join(str(v) for v in vals[i:i + 8]) + ',')
    lines += ['};', '', '#endif', '']
    with open(out, 'w') as f:
        f.write('\n'.join(lines))


if __name__ == '__main__':
    main()
