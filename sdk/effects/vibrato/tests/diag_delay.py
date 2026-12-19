#!/usr/bin/env python3
"""Where the port and the model differ: the taps' delays (d, after each call), the MIX run and the shape, call by
call. usage: diag_delay.py [48000|44100]"""
import ctypes
import sys

import numpy as np

import vblib as V

FS = int(sys.argv[1]) if len(sys.argv) > 1 else 48000


def compare(name, rows):
    c = V.C(FS)
    L = c.lib
    s = L.vb_new()
    L.vb_init(s)
    m = V.M.Vibrato(FS)
    bus = np.zeros(64, np.float32)
    fp = ctypes.POINTER(ctypes.c_float)
    ip = ctypes.POINTER(ctypes.c_int32)
    dd = dm = 0.0
    worst_at = None
    nsw = 0
    for b, r in enumerate(rows):
        k = np.asarray(r, np.int32)
        L.vb_call(bus.ctypes.data_as(fp), s, k.ctypes.data_as(ip))
        ol, orr = [], []
        m.call([0.0] * 32, [0.0] * 32, 0, ol, orr, r)
        for ch in (0, 1):
            e = abs(L.vb_d(s, ch) - m.d[ch])
            if e > dd:
                dd, worst_at = e, (b, ch, m.d[ch])
        dm = max(dm, abs(L.vb_mi(s) - m.mi))
        nsw += L.vb_running(s) != m.running
    L.vb_free(s)
    print(f"  {name:60} max|d diff| {dd:.2e} samples at call/ch/d {worst_at}; max|mix diff| {dm:.2e}; "
          f"calls with another shape {nsw}")
    return dd


import random  # noqa: E402

rnd = random.Random(5)
auto = []
for b in range(900):
    if b % 40 == 0:
        cur = V.row(SPD=rnd.randint(0, 127), DEP=rnd.randint(0, 127), SLEW=rnd.randint(0, 127),
                    WID=rnd.randint(0, 127), MIX=rnd.randint(0, 127), SHP=rnd.randint(0, 127))
    r = list(cur)
    for i in (0, 1, 2, 3, 5):
        r[i] = max(0, min((127 << 8) | 255, r[i] + rnd.randint(-300, 300)))
    auto.append(r)
compare("automation (test_host's)", auto)
for shp in range(4):
    compare(f"{V.M.SHAPES[shp]} SPD 0 DEP 127", V.rows_const(600, SPD=0, DEP=127, SHP=shp * 32))
    compare(f"{V.M.SHAPES[shp]} dearest", V.rows_const(600, SPD=127, DEP=127, SLEW=127, WID=127, MIX=64, SHP=shp * 32))
