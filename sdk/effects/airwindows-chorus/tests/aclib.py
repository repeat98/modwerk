"""ctypes access to the host build of fx_airwindows_chorus (build/ac48.so, tests/build_host.sh) and the shared test signals and settings."""
import ctypes
import math
import random

FR = 32
FS = 48000.0


class Ac:
    def __init__(self, path):
        self.lib = ctypes.CDLL(path)
        self.lib.ac_size.restype = ctypes.c_int
        self.lib.ac_state_clean.restype = ctypes.c_int
        self.lib.ac_state_silent.restype = ctypes.c_int

    def size(self):
        return self.lib.ac_size()

    def run(self, left, right, rows):
        nb = len(rows)
        n = nb * FR
        fa = ctypes.c_float * n
        il, ir = fa(*left[:n]), fa(*right[:n])
        ol, orr = fa(), fa()
        flat = [(-1 if v is None else int(v)) for row in rows for v in row]
        kn = (ctypes.c_int * len(flat))(*flat)
        self.lib.ac_run(il, ir, nb, kn, ol, orr)
        return list(ol), list(orr)

    def reset(self):
        self.lib.ac_reset()

    def step(self, left, right, row):
        bus = (ctypes.c_float * (2 * FR))(*(list(left) + list(right)))
        kn = (ctypes.c_int * 12)(*[(-1 if v is None else int(v)) for v in row])
        self.lib.ac_step(bus, kn)
        return list(bus[:FR]), list(bus[FR:])

    def state(self):
        out = (ctypes.c_float * 16)()
        self.lib.ac_state(out)
        return list(out)

    def clean(self):
        return bool(self.lib.ac_state_clean())

    def silent(self):
        return bool(self.lib.ac_state_silent())


def row(spd=None, rng=None, dep=None, rest=None):
    """A knob row of twelve values (SPD, RNG and DEP in slots 0, 1 and 5); None leaves a value as it is (-1 to the C
    driver)."""
    r = [rest] * 12
    r[0], r[1], r[5] = spd, rng, dep
    return r


def f32(v):
    import struct
    return struct.unpack("<f", struct.pack("<f", v))[0]


def signals(n, fs=FS, seed=5):
    rnd = random.Random(seed)
    s = {}
    s["silence"] = ([0.0] * n, [0.0] * n)
    imp = [0.0] * n
    imp[100] = 1.0
    s["impulse"] = (imp, [0.0] * 50 + imp[:-50])
    s["noise"] = ([rnd.uniform(-0.5, 0.5) for _ in range(n)], [rnd.uniform(-0.5, 0.5) for _ in range(n)])
    k = math.log(1000.0)
    ph = [2 * math.pi * 20 * (n / fs) / k * (math.exp(k * i / n) - 1) for i in range(n)]
    s["sweep"] = ([0.8 * math.sin(p) for p in ph], [0.6 * math.cos(p) for p in ph])
    fr = (110.0, 440.0, 1234.0, 5000.0)
    s["chord"] = ([sum(0.2 * math.sin(2 * math.pi * f * i / fs) for f in fr) for i in range(n)],
                  [sum(0.2 * math.sin(2 * math.pi * f * i / fs + 1.0) for f in fr) for i in range(n)])
    return {k2: ([f32(v) for v in a], [f32(v) for v in b]) for k2, (a, b) in s.items()}


def settings(nb, seed=9):
    rnd = random.Random(seed)
    st = {
        "send default 64/64/127": [row(64, 64, 127)] * nb,
        "no depth 64/64/0": [row(64, 64, 0)] * nb,
        "half depth 64/64/64": [row(64, 64, 64)] * nb,
        "dearest 127/127/127": [row(127, 127, 127)] * nb,
        "every 0": [row(0, 0, 0, 0)] * nb,
        "every 127": [row(127, 127, 127, 127)] * nb,
        "frozen wide 0/127/127": [row(0, 127, 127)] * nb,
        "fast short 120/20/127": [row(120, 20, 127)] * nb,
        "slow wide 30/110/100": [row(30, 110, 100)] * nb,
    }
    auto = []
    for b in range(nb):
        if b % 8 == 0:
            cur = row(rnd.randrange(128), rnd.randrange(128), rnd.choice([rnd.randrange(128), 127, 0]))
        auto.append(cur)
    st["automated every 8 blocks"] = auto
    st["RNG steps 0/127 every 100 blocks"] = [row(80, 127 if (b // 100) % 2 else 0, 127) for b in range(nb)]
    st["DEP steps 0/127 every 100 blocks"] = [row(64, 64, 127 if (b // 100) % 2 else 0) for b in range(nb)]
    return st
