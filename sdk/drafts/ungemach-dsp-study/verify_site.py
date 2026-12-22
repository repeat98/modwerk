"""The site engine (engine.asm, send.c) against voice.asm and the original engine, sample for sample."""
import ctypes as C
import subprocess
import sys

import numpy as np

from rig import G, HERE, MODULE, SDK, Rig

sys.path.insert(0, str(SDK / "octatrack/tools"))
import source_engine as S

STATE, WORDS, WAVES = 0x7ef8, 157, 0x7a5


class Site:
    def __init__(self, work, rig):
        out = f"{work}/site.so"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-Wno-unknown-pragmas", "-Wno-unknown-attributes", "-fPIC", "-shared", "-O2",
                        "-I", MODULE, "-I", work, HERE / "site.c", "-o", out], check=True)
        self.lib = C.CDLL(out)
        self.lib.site.argtypes = [C.c_void_p]*3 + [C.c_uint]*2 + [C.c_void_p]
        self.lib.site.restype = None
        sine, bend, phase = np.empty(1024, np.int16), np.empty(1025, np.int16), np.empty(20, np.uint32)
        rig.lib.tables(np.empty(24576, np.int16).ctypes.data, sine.ctypes.data, bend.ctypes.data, phase.ctypes.data)
        self.tables = tables(sine.astype(int), bend.astype(int), phase.astype(np.int64))

    def engine(self):
        return S.SourceEngine((HERE / "engine.asm").read_text(), {STATE: [0]*WORDS}, self.tables)

    def records(self, rows, split=None, refused=None, track=0):
        n = len(rows)
        rows = np.ascontiguousarray(rows, np.uint16)
        split, refused = (np.zeros(n, np.uint8) if a is None else np.ascontiguousarray(a, np.uint8) for a in (split, refused))
        out = np.zeros((n, 168), np.uint16)
        self.lib.site(rows.ctypes.data, split.ctypes.data, refused.ctypes.data, track, n, out.ctypes.data)
        return out


def tables(sine, bend, phase):
    """The engine's P tables: exact, or this refuses them."""
    i = np.arange(1024)
    h = np.where(i % 512 > 256, 512 - i % 512, i % 512)
    assert np.array_equal(sine, np.where(i < 512, sine[h], -sine[h]))
    step = np.diff(bend, append=bend[-1])[::2]
    assert bend.min() >= 0 and step.min() >= 0 and step.max() < 128
    seeds = np.column_stack((phase >> 8, (phase & 255) << 16)).ravel()
    return [int(w) for w in np.concatenate((sine[:257], bend[::2] << 8 | step, [0, 1229, 2458, 4096], seeds))]


def play(engine, records, slot=0):
    pcm, cost = [], []
    for r in records:
        if r[0] != 0x5547:
            pcm.append(r[8:40].astype(np.int16).astype(int))
            continue
        out, spent = engine.track(r.tolist(), slot)
        pcm.append([((v ^ 0x800000) - 0x800000) >> 8 for v in out])
        cost.append(spent/16)
    return np.array(pcm).reshape(-1, 2), np.array(cost)


def cases(rig, n=4096):
    i, rng = np.arange(n), np.random.default_rng(16)
    yield "random", rig.controls(n, ptch=rng.integers(4 << 8, 125 << 8, n), diss=rng.integers(0, 128 << 8, n), tone=rng.integers(128, size=n),
                                 wave=rng.integers(0, 128 << 8, n), rate=rng.integers(128, size=n), move=rng.integers(128, size=n),
                                 sprd=rng.integers(4, size=n), dirt=rng.integers(128, size=n), pnch=rng.integers(128, size=n),
                                 sync=rng.integers(65536, size=n), trig=i % 13 == 0, frames=np.where(i % 101 == 0, 202, 1))
    yield "default", rig.controls(n)
    yield "repeated punch", rig.controls(n, ptch=4 << 8, diss=0, tone=127, wave=0, sprd=3, dirt=0, move=0, pnch=127, trig=1)
    for p in (4, 28, 99, 124):
        yield f"PTCH {p}, WAVE moving", rig.controls(n, ptch=p << 8, diss=(i % 128) << 8, tone=127, wave=(127 << 8)*(i//512 % 2), rate=63, move=127,
                                                     sprd=3, dirt=127, pnch=127, trig=i % 91 == 0)


def main():
    with G.workdir("ug-site-") as work:
        rig = Rig(work)
        site = Site(work, rig)
        engine = site.engine()
        print(len(engine.words), "engine words with their tables,", WORDS, "X and 1024 Y words")
        rng = np.random.default_rng(3)
        for label, rows in cases(rig):
            want, packets = rig.prepare(rows)
            (study,), meter = rig.run([packets])
            np.testing.assert_array_equal(study, want)
            split = np.where(rows[:, 10] != 0, rng.integers(0, 16, len(rows)), 0)
            split[0] = 0
            for name, parts in ("whole", None), ("split at trigs", split):
                engine.reset()
                got, cost = play(engine, site.records(rows, parts), 2)
                np.testing.assert_array_equal(got, want)
                print(f"{label:22} {name:14} equal {got.size} samples  DSP mean {cost.mean():5.1f} peak {cost[1:].max():5.1f} first {cost[0]:5.1f}"
                      f"  (voice.asm {meter.means[0]:5.1f}, {meter.meter:5.1f})", flush=True)
        refused = np.arange(900)//300 == 1
        records = site.records(rig.controls(900), refused=refused)
        assert np.array_equal(records[:, 0] == 0x5547, ~refused)
        engine.reset()
        pcm, _ = play(engine, records)
        levels = [np.sqrt(np.mean(pcm[at*4800+2400:(at+1)*4800].astype(float)**2)) for at in range(3)]
        print("handed to the ColdFire and back: rms", " ".join(f"{v:.0f}" for v in levels))
        assert min(levels) > max(levels)/4


if __name__ == "__main__":
    main()
