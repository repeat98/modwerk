#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""What the DSP ledger can let in, from dsp-costs.json (a host program, no unit): the dearest real load of every
combination of stock and released module effects a full ledger admits on each core, and how many of each module fit a
core with a FILTER on every FX1. `real` is each effect's charge or its reading, whichever is more; machine
voices are left out, as each reads at or below its charge. Memory limits (FX2 delay blocks, code
words) are not the ledger's: the table marks the modules the delay blocks stop first.

    python3 dsp_places.py
"""
from build_core import DSP_COSTS, dsp_allowance, dsp_loaded

FRAME = DSP_COSTS['frame']
OWN = (DSP_COSTS['ownWork']['tracks5to8'], DSP_COSTS['ownWork']['tracks1to4'])  # by core, as dsp_allowance
BEFORE = (3120, 3565)  # 0.8.10's allowances, the same cores
FX2_ONLY = {20, 21, 22}  # stock's reverbs
def blocks(row):
    """FX2 delay blocks a core has for this module: block 2 is closed to modules (stock_hook_resources.c), and block 3 to
    one past dsp.c's WINDOW_TAIL."""
    return 4 if not row['buffer'] or row['slots'] != 'fx2' else 2 if row['buffer'] > 0x3e00 else 3


def items(price):
    """(charge, real cycles, on FX1, on FX2) of every effect, at `price`: 'cycles' or 'before'."""
    def real(row): return max(row['cycles'], row['read'])
    stock = [(row[price], real(row), row['id'] not in FX2_ONLY, True) for row in DSP_COSTS['stock']]
    return stock + [(row[price], real(row), row['slots'] != 'fx2', True) for row in DSP_COSTS['packages']]


def dearest(allowance, price='cycles'):
    """The most real cycles any four FX1 and four FX2 effects take whose charges fit `allowance`."""
    best = [0] * (allowance + 1)  # best[c]: the most real cycles for charges up to c
    for slot in range(8):
        usable = [(charge, real) for charge, real, fx1, fx2 in items(price) if (fx1 if slot < 4 else fx2)]
        best = [max([best[c]] + [best[c - charge] + real for charge, real in usable if charge <= c]) for c in range(allowance + 1)]
    return best[allowance]


def percent(cycles, core):
    return 100 * (OWN[core] + cycles) / FRAME


def places(row, allowance, price='cycles'):
    """How many of the module fit on FX2 beside a FILTER on every FX1 (each released one runs on FX2)."""
    filters = next(s[price] for s in DSP_COSTS['stock'] if s['name'] == 'FILTER')
    return min(4, (allowance - 4 * filters) // row[price])


def main():
    ceilings = (DSP_COSTS['ceiling'], 95)
    print('Dearest real load a full ledger admits, percent of a core (T1-T4 / T5-T8):')
    print('  before 0.8.11      %.1f / %.1f' % tuple(percent(dearest(BEFORE[c], 'before'), c) for c in (1, 0)))
    for ceiling, what in [(c, 'a pick') for c in ceilings] + [(dsp_loaded(c), 'loaded') for c in ceilings]:
        allowance = dsp_allowance(ceiling)
        print('  at %d %%, %s %.1f / %.1f   (%d / %d cycles)' % (ceiling, what,
              *(percent(dearest(allowance[c]), c) for c in (1, 0)), allowance[1], allowance[0]))
    print('\nPlaces a core with FILTER on every FX1 (T1-T4 / T5-T8; *n the ledger has room, delay memory stops at n):')
    print('%-20s %6s %6s   %s' % ('module', 'was', 'now', '   '.join(['before', *('at %d %%' % c for c in ceilings)])))
    for row in DSP_COSTS['packages']:
        cells = []
        for allowance, price in ((BEFORE, 'before'), *((dsp_allowance(c), 'cycles') for c in ceilings)):
            n = places(row, allowance[1], price), places(row, allowance[0], price)
            cells.append('%d/%d%s' % (*n, '*%d' % blocks(row) if max(n) > blocks(row) else '  '))
        print('%-20s %6d %6d   %s' % (row['id'], row['before'], row['cycles'], '    '.join(cells)))


if __name__ == '__main__':
    main()
