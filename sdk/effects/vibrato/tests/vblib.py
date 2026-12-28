"""Shared helpers for the tests: the C build through ctypes, signals, settings rows."""
import ctypes
import math
import os
import random
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # the effect's folder: the host builds are in its build/ (tests/build_host.sh)
sys.path.insert(0, HERE)
import vibrato_dt2 as M  # noqa: E402

FR = 32


class C:
    """the port's host build"""

    def __init__(self, fs=48000):
        self.lib = ctypes.CDLL(os.path.join(ROOT, "build", "vb48.so" if fs == 48000 else "vb44.so"))
        L = self.lib
        assert L.vb_fs() == fs
        self.fs = fs
        fp = ctypes.POINTER(ctypes.c_float)
        ip = ctypes.POINTER(ctypes.c_int32)
        L.vb_run.argtypes = [fp, fp, ctypes.c_int, ip, fp, fp]
        L.vb_new.restype = ctypes.c_void_p
        for n in ("vb_init", "vb_free"):
            getattr(L, n).argtypes = [ctypes.c_void_p]
        L.vb_start.argtypes = [ctypes.c_void_p, ip]
        L.vb_call.argtypes = [fp, ctypes.c_void_p, ip]
        L.vb_mi.argtypes = [ctypes.c_void_p]
        L.vb_mi.restype = ctypes.c_float
        L.vb_ei.argtypes = [ctypes.c_void_p]
        L.vb_running.argtypes = [ctypes.c_void_p]
        L.vb_noise.argtypes = [ctypes.c_void_p]
        L.vb_noise.restype = ctypes.c_uint
        L.vb_d.argtypes = [ctypes.c_void_p, ctypes.c_int]
        L.vb_d.restype = ctypes.c_float
        self.size = L.vb_size()

    def run(self, l, r, rows):
        """l, r: float arrays (a multiple of 32); rows: one 12-word row a call -> (outl, outr) float32 arrays"""
        n = len(rows)
        l = np.ascontiguousarray(np.asarray(l, dtype=np.float32)[:n * FR])
        r = np.ascontiguousarray(np.asarray(r, dtype=np.float32)[:n * FR])
        k = np.ascontiguousarray(np.asarray(rows, dtype=np.int32).reshape(-1))
        ol = np.zeros(n * FR, np.float32)
        orr = np.zeros(n * FR, np.float32)
        fp = ctypes.POINTER(ctypes.c_float)
        ip = ctypes.POINTER(ctypes.c_int32)
        self.lib.vb_run(l.ctypes.data_as(fp), r.ctypes.data_as(fp), n, k.ctypes.data_as(ip),
                        ol.ctypes.data_as(fp), orr.ctypes.data_as(fp))
        return ol, orr


def model_run(l, r, rows, fs=48000):
    v = M.Vibrato(fs)
    ol, orr = v.run([float(x) for x in np.asarray(l, np.float32)], [float(x) for x in np.asarray(r, np.float32)],
                    rows)
    return np.array(ol), np.array(orr), v


def row(**kw):
    return M.words(**kw)


def rows_const(n, **kw):
    r = row(**kw)
    return [r] * n


def sig(kind, n, fs=48000, seed=1):
    t = np.arange(n) / fs
    rnd = np.random.default_rng(seed)
    if kind == "silence":
        return np.zeros(n), np.zeros(n)
    if kind == "impulse":           # an impulse every 4,800 samples (0.1 s), alternating sign on R
        l = np.zeros(n)
        l[100::4800] = 0.9
        r = -l
        return l, r
    if kind == "sine":
        return 0.5 * np.sin(2 * np.pi * 440 * t), 0.5 * np.sin(2 * np.pi * 660 * t)
    if kind == "sweep":             # 20 Hz to 20 kHz, exponential
        T = n / fs
        k = math.log(1000.0)
        ph = 2 * np.pi * 20 * T / k * (np.exp(k * t / T) - 1)
        return 0.8 * np.sin(ph), 0.6 * np.cos(ph)
    if kind == "noise":
        return rnd.uniform(-0.7, 0.7, n), rnd.uniform(-0.7, 0.7, n)
    if kind == "fullnoise":
        return rnd.uniform(-1, 1, n), rnd.uniform(-1, 1, n)
    if kind == "square":
        s = np.where((np.arange(n) // 55) % 2 == 0, 1.0, -1.0)
        return s, -s
    if kind == "over":              # 4x over full scale
        s = np.where((np.arange(n) // 37) % 2 == 0, 4.0, -4.0)
        return s, rnd.uniform(-4, 4, n)
    raise ValueError(kind)


def snr(ref, x):
    ref = np.asarray(ref, np.float64)
    e = np.asarray(x, np.float64) - ref
    pe = np.mean(e * e)
    ps = np.mean(ref * ref)
    if pe == 0:
        return float("inf")
    if ps == 0:
        return -float("inf")
    return 10 * math.log10(ps / pe)


def db(x):
    return 20 * math.log10(x) if x > 0 else -float("inf")
