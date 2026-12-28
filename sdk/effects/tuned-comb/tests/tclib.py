"""Shared helpers for the TUNED COMB port's tests: the host C build through ctypes, test signals, parameter rows,
and the ring's pitch and T60 estimators."""
import ctypes
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "model"))  # this port's folder
sys.path.insert(0, HERE)  # sdk/effects/tuned-comb/tests, where tc48.py sits beside this file
import tc48 as M  # noqa: E402

FR = M.FRAMES


class Host:
    def __init__(self, so):
        self.lib = ctypes.CDLL(so)
        f32p = np.ctypeslib.ndpointer(np.float32, flags="C_CONTIGUOUS")
        i32p = ctypes.c_void_p
        self.lib.tc_render.argtypes = [f32p, f32p, ctypes.c_int, i32p, f32p, f32p, ctypes.c_void_p, ctypes.c_void_p]
        self.lib.tc_render_state.argtypes = [f32p, f32p, ctypes.c_int, i32p, f32p, f32p]
        self.lib.tc_render_state.restype = ctypes.c_float
        self.size = self.lib.tc_size()

    def render(self, left, right, rows, init_at=()):
        """rows: an (nb, 16) int array or None. -> (outl, outr, trace (nb, 3))"""
        left = np.ascontiguousarray(left, np.float32)
        right = np.ascontiguousarray(right, np.float32)
        nb = len(left) // FR
        ol = np.zeros(nb * FR, np.float32)
        orr = np.zeros(nb * FR, np.float32)
        tr = np.zeros(nb * 3, np.float32)
        p = None if rows is None else np.ascontiguousarray(rows, np.int32)
        ia = np.array(list(init_at) + [-1], np.int32)
        self.lib.tc_render(left, right, nb, None if p is None else p.ctypes.data, ol, orr, tr.ctypes.data,
                           ia.ctypes.data)
        return ol, orr, tr.reshape(nb, 3)

    def render_state(self, left, right, rows):
        left = np.ascontiguousarray(left, np.float32)
        right = np.ascontiguousarray(right, np.float32)
        nb = len(left) // FR
        ol = np.zeros(nb * FR, np.float32)
        orr = np.zeros(nb * FR, np.float32)
        p = np.ascontiguousarray(rows, np.int32)
        big = self.lib.tc_render_state(left, right, nb, p.ctypes.data, ol, orr)
        return ol, orr, big


def row(PTCH=35, FINE=64, LP=127, FB=96, MIX=127, frac=None):
    """a parameter row from knob values (floats keep their fraction: the LFO's bits)"""
    r = [0] * 16
    for i, v in ((0, PTCH), (1, FINE), (2, LP), (3, FB), (5, MIX)):
        r[i] = int(round(v * 256))
    return r


def rows_const(nb, **kw):
    return np.array([row(**kw)] * nb, np.int64)


def model_render(left, right, rows, init_at=(), force=None):
    """force: an (nb, 3) array of L, b, g a block to run the model's audio path on (the C's trace)"""
    tc = M.TunedComb()
    nb = len(left) // FR
    ol, orr, tr = [], [], []
    for b in range(nb):
        if b in init_at:
            tc.init()
        bus = [float(v) for v in left[b * FR:(b + 1) * FR]] + [float(v) for v in right[b * FR:(b + 1) * FR]]
        tc.block(bus, None if rows is None else [int(v) for v in rows[b]], None if force is None else force[b])
        ol += bus[:FR]
        orr += bus[FR:]
        tr.append((tc.L, tc.b, tc.g))
    return np.array(ol), np.array(orr), np.array(tr)


# ---- signals (48 kHz unless fs given) ---------------------------------------------------------------
def silence(n):
    return np.zeros(n), np.zeros(n)


def impulse(n):
    l = np.zeros(n)
    r = np.zeros(n)
    l[0] = 0.5
    r[7] = -0.5
    return l, r


def sweep(n, fs=M.FS, f1=20.0, f2=20000.0, amp=0.5):
    t = np.arange(n) / fs
    T = n / fs
    k = math.log(f2 / f1)
    ph = 2 * math.pi * f1 * T / k * (np.exp(t / T * k) - 1)
    return amp * np.sin(ph), amp * np.sin(ph + 0.3)


def noise(n, seed=1, amp=0.5):
    rng = np.random.default_rng(seed)
    return amp * rng.uniform(-1, 1, n), amp * rng.uniform(-1, 1, n)


def square(n, f=110.0, amp=1.0, fs=M.FS):
    t = np.arange(n) / fs
    s = amp * np.sign(np.sin(2 * math.pi * f * t) + 1e-12)
    return s, -s


def dc(n, level=1e-3):
    return np.full(n, level), np.full(n, -level / 2)


def loop_impulse(n, fs, c_dc, a=0.5):
    """an impulse AT THE LOOP: a, then a * c_dc held, so the DC blocker passes exactly an impulse (its dc after
    the first sample is a * c_dc and every later hp is 0)"""
    x = np.full(n, a * c_dc)
    x[0] = a
    return x


# ---- estimators (as the Octatrack module's gate, in numpy) --------------------------------------------
def ring_cents(x, f_target, fs):
    """the ring's fundamental against f_target: the Hann-windowed spectrum's peak within a third of an octave,
    a 48-point grid and a golden-section search on the DFT's magnitude"""
    x = np.asarray(x, np.float64)
    top = np.max(np.abs(x))
    idx = np.nonzero(np.abs(x) > top * 1e-4)[0]
    last = idx[-1] if len(idx) else len(x) - 1
    x = x[:max(last + 1, 2048)]
    n = len(x)
    win = x * (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n) / (n - 1)))
    k = np.arange(n)

    def mag(f):
        z = np.exp(-2j * np.pi * f / fs * k)
        v = np.dot(win, z)
        return (v * v.conjugate()).real

    lo, hi = f_target * 2 ** (-1 / 6), f_target * 2 ** (1 / 6)
    grid = [lo * (hi / lo) ** (i / 47) for i in range(48)]
    kk = max(range(48), key=lambda i: mag(grid[i]))
    a, b = grid[max(0, kk - 1)], grid[min(47, kk + 1)]
    g = (math.sqrt(5) - 1) / 2
    c, d = b - g * (b - a), a + g * (b - a)
    fc, fd = mag(c), mag(d)
    for _ in range(50):
        if fc > fd:
            b, d, fd = d, c, fc
            c = b - g * (b - a)
            fc = mag(c)
        else:
            a, c, fc = c, d, fd
            d = a + g * (b - a)
            fd = mag(d)
    return 1200 * math.log2((a + b) / 2 / f_target)


def t60(x, period, fs):
    """the ring's T60 from its envelope: block RMS in dB over two periods (at least 512 samples at 44.1 kHz, so
    11.6 ms), a least-squares line from 15 dB to 55 dB under the peak block"""
    w = max(int(round(512 * fs / 44100)), int(2 * period))
    x = np.asarray(x, np.float64)
    nb = (len(x) - w) // w
    db = np.array([10 * math.log10(np.mean(x[i * w:(i + 1) * w] ** 2) + 1e-30) for i in range(nb)])
    top = db.max()
    k0 = int(db.argmax())
    pts = [(i * w / fs, d) for i, d in enumerate(db) if i > k0 and top - 55 < d < top - 15]
    if len(pts) < 4:
        return None
    t = np.array([p[0] for p in pts])
    d = np.array([p[1] for p in pts])
    slope = np.polyfit(t, d, 1)[0]
    return -60 / slope


def snr_db(ref, got):
    ref = np.asarray(ref, np.float64)
    err = np.asarray(got, np.float64) - ref
    e2 = float(np.sum(err * err))
    s2 = float(np.sum(ref * ref))
    if e2 == 0:
        return math.inf
    if s2 == 0:
        return -math.inf
    return 10 * math.log10(s2 / e2)
