#!/usr/bin/env python3
"""The envelope times, knob 0..127 -> ms: 0 is instant, 127 is 10 s (AMP REL: never ends).

Round steps up to 30 ms, then equal ratios. The AMP envelope moves every sample and plays all of them. The
FILTER's moves once every 16 samples, so up to 5 ms its times are whole blocks (`grid`).
"""
import sys

TOP = 10000.0
BLOCK = 16 / 44.1                       # ms
STEPS = [(0.4, 3.0, 0.1), (3.2, 5.0, 0.2), (5.5, 10.0, 0.5), (11.0, 20.0, 1.0), (22.0, 30.0, 2.0)]


def curve(floor=0.4, grid=None):
    t = [0.0]
    if grid:                                   # whole periods of the hardware up to 5 ms
        n = 1
        while n * grid <= 5.2:
            t.append(n * grid)
            n += 1
    for lo, hi, step in STEPS:
        for k in range(int(round((hi - lo) / step)) + 1):
            v = lo + k * step
            if v >= floor - 1e-9 and v > t[-1] + (0.3 if grid else 1e-9):
                t.append(round(v, 3))
    k0 = len(t) - 1
    r = (TOP / t[k0]) ** (1 / (127 - k0))
    t += [t[k0] * r ** (k - k0) for k in range(k0 + 1, 128)]
    assert len(t) == 128 and all(b > a for a, b in zip(t, t[1:]))
    return t


CURVES = {'full': curve(), 'octatrack-filter': curve(grid=BLOCK)}

if __name__ == '__main__':
    for name, t in CURVES.items():
        n = lambda ms: sum(0 < x <= ms + 0.2 * (ms == 5) for x in t)
        print(f'{name}: up to 1/5/30/1000 ms: {n(1)}/{n(5)}/{n(30)}/{n(1000)}; top click {100 * (t[127] / t[126] - 1):.1f} %')
        if '-v' in sys.argv:
            print(' '.join(f'{x:.4g}' for x in t))
