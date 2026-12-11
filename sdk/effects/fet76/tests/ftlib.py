"""Shared test helpers: the host C build through ctypes, and test signals."""
import ctypes
import math
import random
import struct

import fet76_dt2 as M


def f32(v):
    return struct.unpack("<f", struct.pack("<f", v))[0]


def bits(v):
    return struct.unpack("<I", struct.pack("<f", v))[0]


class Host:
    def __init__(self, so):
        self.lib = ctypes.CDLL(so)
        self.frames = self.lib.ft_frames()
        self.size = self.lib.ft_size()

    def run(self, L, Rr, rows):
        """rows: one row (16 ints) or a row a block. Returns output lists and the end state (uA, uB, mL, mR)."""
        fr = self.frames
        n = len(L) // fr * fr
        nb = n // fr
        FA = ctypes.c_float * n
        inl, inr = FA(*L[:n]), FA(*Rr[:n])
        outl, outr = FA(), FA()
        single = not isinstance(rows[0], (list, tuple))
        flat = list(rows) if single else [w for r in rows[:nb] for w in r]
        W = (ctypes.c_int32 * len(flat))(*flat)
        st = (ctypes.c_float * 4)()
        self.lib.ft_run(inl, inr, nb, W, 0 if single else 1, outl, outr, st)
        return list(outl), list(outr), list(st)


def signal(kind, n, fs, seed=1):
    rnd = random.Random(seed)
    if kind == "silence":
        return [0.0] * n, [0.0] * n
    if kind == "impulse":
        l = [0.0] * n; r = [0.0] * n
        l[5] = 1.0; r[37] = -0.5
        return l, r
    if kind == "sweep":                       # 20 Hz .. 20 kHz, log, 0.8 / 0.4
        k = math.log(1000.0)
        ph = [2 * math.pi * 20 * (n / fs) / k * (math.exp(k * i / n) - 1) for i in range(n)]
        return [0.8 * math.sin(p) for p in ph], [0.4 * math.cos(p) for p in ph]
    if kind == "noise":
        return [rnd.uniform(-0.7, 0.7) for _ in range(n)], [rnd.uniform(-0.7, 0.7) for _ in range(n)]
    if kind == "bursts":                      # 1 kHz bursts at -30 / 0 dBFS, 50 ms each
        per = int(0.05 * fs)
        a = [(1.0 if (i // per) % 2 else 0.0316) * math.sin(2 * math.pi * 1000 * i / fs) for i in range(n)]
        return a, [0.7 * v for v in a]
    if kind == "loud":                        # over-range square and noise, 4x full scale
        return ([4.0 if (i // 60) % 2 else -4.0 for i in range(n)],
                [rnd.uniform(-4.0, 4.0) for _ in range(n)])
    if kind == "tiny":                        # 1e-20 noise: products land in the subnormals
        return [rnd.uniform(-1e-20, 1e-20) for _ in range(n)], [rnd.uniform(-1e-20, 1e-20) for _ in range(n)]
    if kind == "drum":                        # decaying 80 Hz thump every 0.25 s, then silence after 3/4
        per = int(0.25 * fs)
        a = []
        for i in range(n):
            t = (i % per) / fs
            a.append(0.0 if i > 3 * n // 4 else 0.95 * math.exp(-t * 18) * math.sin(2 * math.pi * 80 * t))
        return a, [v * 0.8 for v in a]
    raise ValueError(kind)


def f32list(x):
    return [f32(v) for v in x]
