"""ctypes driver for the host build (build/rz48.so) and the test signals, shared by the tests."""
import ctypes
import math
import os
import pathlib
import random
import struct

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
BUILD = pathlib.Path(os.environ.get("RZ_BUILD") or HERE.parent / "build")
FR = 32
FS = 48000
STATE_FLOATS = 42                     # 8 modes x (c, s, u, v, g), lp, key


class Rz:
    def __init__(self, so=BUILD / "rz48.so"):
        self.lib = ctypes.CDLL(str(so))
        self.size = self.lib.rz_size()

    def run(self, xl, xr, rows):
        n = len(rows)
        xl = np.ascontiguousarray(np.asarray(xl, dtype=np.float32)[:n * FR])
        xr = np.ascontiguousarray(np.asarray(xr, dtype=np.float32)[:n * FR])
        assert len(xl) == n * FR and len(xr) == n * FR
        w = np.ascontiguousarray(np.asarray(rows, dtype=np.int32).reshape(-1))
        ol = np.zeros(n * FR, dtype=np.float32)
        orr = np.zeros(n * FR, dtype=np.float32)
        st = ctypes.create_string_buffer(self.size)
        f = ctypes.POINTER(ctypes.c_float)
        self.lib.rz_run(xl.ctypes.data_as(f), xr.ctypes.data_as(f), ctypes.c_int(n),
                        w.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)), ol.ctypes.data_as(f),
                        orr.ctypes.data_as(f), st)
        state = struct.unpack(f"<{STATE_FLOATS - 1}fi", st.raw[:4 * STATE_FLOATS])
        return ol, orr, state

    def coefs(self, row):
        """The C's tuning of one param row: 8 x (c, s, g), float32 values as Python floats."""
        w = (ctypes.c_int32 * 16)(*row)
        out = (ctypes.c_float * 24)()
        self.lib.rz_coefs(w, out)
        return list(out)


def f32(a):
    return np.asarray(a, dtype=np.float32)


def signal(kind, n, seed=7):
    """Stereo test signals at 48 kHz, as float32."""
    rnd = np.random.default_rng(seed)
    t = np.arange(n) / FS
    if kind == "silence":
        l = r = np.zeros(n)
    elif kind == "impulse":
        l = np.zeros(n)
        l[64] = 1.0
        r = l.copy()
    elif kind == "sweep":
        k = math.log(1000.0)
        ph = 2 * math.pi * 20 * (n / FS) / k * (np.exp(k * np.arange(n) / n) - 1)
        l, r = 0.8 * np.sin(ph), 0.4 * np.cos(ph)
    elif kind == "noise":
        l, r = rnd.uniform(-0.5, 0.5, n), rnd.uniform(-0.5, 0.5, n)
    elif kind == "hits":
        env = np.exp(-(t % 0.25) / 0.01)
        l = 0.9 * env * rnd.uniform(-1, 1, n)
        r = 0.9 * env * rnd.uniform(-1, 1, n)
    elif kind == "hot440":
        l = r = np.sin(2 * math.pi * 440 * t) * (1 - 2 ** -23)
    elif kind == "square4x":
        l = np.where((np.arange(n) // 55) % 2, 4.0, -4.0)
        r = -l
    elif kind == "dc":
        l = r = np.ones(n)
    elif kind == "tiny":
        l, r = rnd.uniform(-1e-30, 1e-30, n), rnd.uniform(-1e-30, 1e-30, n)
    elif kind == "burst-then-silence":
        l = np.zeros(n)
        r = np.zeros(n)
        m = min(n, FS // 4)
        l[:m] = rnd.uniform(-0.9, 0.9, m)
        r[:m] = rnd.uniform(-0.9, 0.9, m)
    else:
        raise ValueError(kind)
    return f32(l), f32(r)


def snr_db(ref, got):
    ref = np.asarray(ref, dtype=np.float64)
    err = np.asarray(got, dtype=np.float64) - ref
    pe, pr = float(np.sum(err * err)), float(np.sum(ref * ref))
    if pe == 0:
        return math.inf
    if pr == 0:
        return -math.inf
    return 10 * math.log10(pr / pe)
