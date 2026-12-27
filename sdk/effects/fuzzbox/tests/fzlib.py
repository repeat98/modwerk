"""Shared helpers for Fuzzbox's C-port tests: the host builds through ctypes and the test signals."""
import ctypes
import math
import random
import struct

KNOB_DEFAULTS = (64, 64, 64, 127, 0, 0, 0, 0, 0, 0, 0, 0)   # C slots 0-11 (MODE at 6 as 0..127, SPUT at 8)


class Fz:
    def __init__(self, so, frames):
        self.lib = ctypes.CDLL(so)
        self.frames = frames
        self.size = self.lib.fz_size()

    def run(self, left, right, knob_rows):
        """knob_rows: one 12-tuple a block (C slots). Returns out_l, out_r, raw state bytes."""
        f = self.frames
        nb = (len(left) + f - 1) // f
        n = nb * f
        L = (ctypes.c_float * n)(*(list(left) + [0.0] * (n - len(left))))
        R = (ctypes.c_float * n)(*(list(right) + [0.0] * (n - len(right))))
        K = (ctypes.c_ubyte * (12 * nb))(*[v for row in knob_rows[:nb] for v in row])
        OL, OR = (ctypes.c_float * n)(), (ctypes.c_float * n)()
        st = ctypes.create_string_buffer(self.size)
        self.lib.fz_run(L, R, nb, K, OL, OR, st)
        return list(OL)[:len(left)], list(OR)[:len(right)], st.raw


def state_floats(raw):
    """Every 4-byte word of the struct read as a float (ints read as tiny denormal-looking floats are skipped
    by the caller using offsets; here only the two channel blocks and env are taken: the struct's last 12 floats
    are the channel states)."""
    vals = struct.unpack(f"<{len(raw) // 4}f", raw)
    return vals


def signals(n, fs, seed=1):
    rnd = random.Random(seed)
    sig = {}
    sig["silence"] = ([0.0] * n, [0.0] * n)
    imp_l, imp_r = [0.0] * n, [0.0] * n
    imp_l[100] = 0.9
    imp_r[300] = -0.9
    sig["impulse"] = (imp_l, imp_r)
    f0, f1, T = 20.0, 20000.0, n / fs
    k = math.log(f1 / f0)
    ph = [2 * math.pi * f0 * T / k * (math.exp(k * i / n) - 1) for i in range(n)]
    sig["sweep"] = ([0.7 * math.sin(p) for p in ph], [0.3 * math.cos(p) for p in ph])
    sig["noise"] = ([rnd.uniform(-0.5, 0.5) for _ in range(n)], [rnd.uniform(-0.5, 0.5) for _ in range(n)])
    a = 10 ** (-30 / 20)
    sig["quiet110"] = ([a * math.sin(2 * math.pi * 110 * i / fs) for i in range(n)],
                       [a * math.sin(2 * math.pi * 110 * i / fs + 1) for i in range(n)])
    tau = 0.05 * fs
    sig["pluck220"] = ([0.9 * math.exp(-i / tau) * math.sin(2 * math.pi * 220 * i / fs) for i in range(n)],
                       [0.9 * math.exp(-i / tau) * math.sin(2 * math.pi * 330 * i / fs) for i in range(n)])
    return sig


def settings(nblocks, seed=7):
    """name -> list of knob rows in C slots, one a block."""
    out = {}

    def const(**kw):
        row = list(KNOB_DEFAULTS)
        names = {"dist": 0, "tone": 1, "vol": 2, "mix": 3, "mode": 6, "sput": 8}
        for k, v in kw.items():
            row[names[k]] = v
        return [tuple(row)] * nblocks
    for m, name in enumerate(("SUST", "VINT", "CLIP", "OCTV")):
        mv = m * 32
        out[f"{name} default"] = const(mode=mv)
        out[f"{name} dearest"] = const(mode=mv, dist=127, tone=127, vol=127, mix=127, sput=127)
        out[f"{name} all0"] = const(mode=mv, dist=0, tone=0, vol=0, mix=0, sput=0)
        out[f"{name} d127t0"] = const(mode=mv, dist=127, tone=0)
        out[f"{name} d0t127 mix64 sput64"] = const(mode=mv, dist=0, tone=127, mix=64, sput=64, vol=100)
    rnd = random.Random(seed)
    rows, row = [], list(KNOB_DEFAULTS)
    for b in range(nblocks):
        if b % 37 == 5:
            for i in (0, 1, 2, 3, 8):
                row[i] = rnd.randrange(128)
            if rnd.random() < 0.5:
                row[6] = rnd.randrange(4) * 32
        rows.append(tuple(row))
    out["automation (MODE too)"] = rows
    rnd = random.Random(seed + 1)
    rows, row = [], list(KNOB_DEFAULTS)
    for b in range(nblocks):
        if b % 23 == 3:
            for i in (0, 1, 2, 3, 8):
                row[i] = rnd.randrange(128)
        rows.append(tuple(row))
    out["automation (no MODE)"] = rows
    return out
