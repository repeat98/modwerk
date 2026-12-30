"""The host build through ctypes, and the test signals."""
import ctypes
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)  # the model sits beside the tests; the host builds in the folder's build/
import vca160_dt2 as D  # noqa: E402

FR = D.FRAMES
WORDS = D.WORDS


class Vc:
    def __init__(self, name="vc48.so"):
        self.lib = ctypes.CDLL(os.path.join(ROOT, "build", name))
        self.fs = self.lib.vc_fs()
        self.size = self.lib.vc_size()
        fp = ctypes.POINTER(ctypes.c_float)
        ip = ctypes.POINTER(ctypes.c_int32)
        self.lib.vc_run.argtypes = [fp, fp, ctypes.c_int, ip, fp, fp, fp, ctypes.c_void_p]
        self.lib.vc_run_set.argtypes = [fp, fp, ctypes.c_int, ctypes.POINTER(ctypes.c_ubyte), fp, fp]

    def run(self, L, R, rows):
        """rows: one 16-word row a block (len(rows) blocks). Returns (L', R', S after each block, state bytes)."""
        nb = len(rows)
        L = np.ascontiguousarray(np.asarray(L, np.float32)[:nb * FR])
        R = np.ascontiguousarray(np.asarray(R, np.float32)[:nb * FR])
        rw = np.ascontiguousarray(np.asarray(rows, np.int32).reshape(nb * WORDS))
        oL = np.zeros(nb * FR, np.float32)
        oR = np.zeros(nb * FR, np.float32)
        S = np.zeros(nb, np.float32)
        st = ctypes.create_string_buffer(self.size)
        fp = ctypes.POINTER(ctypes.c_float)
        self.lib.vc_run(L.ctypes.data_as(fp), R.ctypes.data_as(fp), nb,
                        rw.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)), oL.ctypes.data_as(fp),
                        oR.ctypes.data_as(fp), S.ctypes.data_as(fp), st)
        return oL, oR, S, st.raw

    def run_set(self, L, R, knobs):
        nb = len(knobs)
        L = np.ascontiguousarray(np.asarray(L, np.float32)[:nb * FR])
        R = np.ascontiguousarray(np.asarray(R, np.float32)[:nb * FR])
        kn = np.ascontiguousarray(np.asarray(knobs, np.uint8).reshape(nb * 12))
        oL = np.zeros(nb * FR, np.float32)
        oR = np.zeros(nb * FR, np.float32)
        fp = ctypes.POINTER(ctypes.c_float)
        self.lib.vc_run_set(L.ctypes.data_as(fp), R.ctypes.data_as(fp), nb,
                            kn.ctypes.data_as(ctypes.POINTER(ctypes.c_ubyte)), oL.ctypes.data_as(fp),
                            oR.ctypes.data_as(fp))
        return oL, oR


def f32(x):
    return np.asarray(x, np.float32)


def signal(kind, n, fs=48000.0, seed=1, amp=0.5):
    rnd = np.random.default_rng(seed)
    t = np.arange(n) / fs
    if kind == "silence":
        z = np.zeros(n)
        return z, z.copy()
    if kind == "impulse":
        L = np.zeros(n); R = np.zeros(n)
        L[5] = 1.0; R[37] = -0.5
        return L, R
    if kind == "sweep":                      # 20 Hz to 20 kHz, exponential, with a level ramp -40..0 dBFS
        k = math.log(1000.0)
        ph = 2 * math.pi * 20 * (n / fs) / k * (np.exp(k * np.arange(n) / n) - 1)
        lv = 10 ** ((-40 + 40 * np.arange(n) / n) / 20)
        return lv * np.sin(ph), 0.7 * lv * np.cos(ph)
    if kind == "noise":
        return amp * rnd.uniform(-1, 1, n), amp * rnd.uniform(-1, 1, n)
    if kind == "drums":                     # decaying bursts every 250 ms, some loud, some soft
        L = np.zeros(n); R = np.zeros(n)
        per = int(0.25 * fs)
        for i, s0 in enumerate(range(0, n, per)):
            m = min(per, n - s0)
            env = np.exp(-np.arange(m) / (0.04 * fs)) * (1.0 if i % 2 == 0 else 0.15)
            L[s0:s0 + m] = env * np.sin(2 * math.pi * 80 * np.arange(m) / fs) + 0.3 * env * rnd.uniform(-1, 1, m)
            R[s0:s0 + m] = 0.8 * L[s0:s0 + m]
        return L, R
    if kind == "steps":                     # 1 kHz tone stepping between -40, -6, -20, 0 dBFS every 0.5 s
        lv = np.array([-40, -6, -20, 0, -30, -3])
        idx = np.minimum((t / 0.5).astype(int), len(lv) - 1)
        a = 10 ** (lv[idx] / 20)
        return a * np.sin(2 * math.pi * 1000 * t), a * np.sin(2 * math.pi * 1000 * t + 0.3)
    if kind == "square":
        s = np.where((np.arange(n) // 96) % 2, 1.0, -1.0)
        return s, -s
    raise ValueError(kind)
