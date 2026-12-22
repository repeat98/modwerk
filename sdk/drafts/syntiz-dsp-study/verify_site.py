"""The site engine (engine.asm, send.c) against voice.asm sample for sample, then with split frames against wave_play."""
import ctypes as C
import subprocess
import sys

import numpy as np

from audition import residual
from rig import FIELDS, G, HERE, MODULE, NAMES, SDK, Rig

sys.path.insert(0, str(SDK / "octatrack/tools"))
import source_engine as S

STATE, WORDS = 0x7b92, 0x65


class Site:
    def __init__(self, work):
        out = f"{work}/site.so"
        subprocess.run(["cc", "-Wall", "-Wextra", "-Werror", "-Wno-unknown-pragmas", "-Wno-unknown-attributes", "-fPIC", "-shared", "-O2", "-I", MODULE,
                        HERE / "site.c", "-o", out], check=True)
        self.lib = C.CDLL(out)
        self.lib.site.argtypes = [C.c_void_p]*5 + [C.c_uint]*3 + [C.c_void_p]*3
        self.lib.site.restype = None
        self.text = (HERE / "engine.asm").read_text().replace("@STATE@", "$%x" % STATE)

    def engine(self):
        return S.SourceEngine(self.text, {STATE: [0]*WORDS})

    def records(self, rows, hz, trig, split, track=0, busy=0, reference=False, refused=None):
        n = len(rows)
        rows = np.ascontiguousarray(rows, np.uint8)
        inc = np.broadcast_to(np.rint(np.asarray(hz)*2**32/44100), (n,)).astype(np.uint32)
        trig, split = np.ascontiguousarray(trig, np.uint8), np.ascontiguousarray(split, np.uint8)
        refused = np.zeros(n, np.uint8) if refused is None else np.ascontiguousarray(refused, np.uint8)
        out, pcm, bad = np.zeros((n, 168), np.uint16), np.zeros(n*16, np.int16), C.c_uint()
        self.lib.site(rows.ctypes.data, inc.ctypes.data, trig.ctypes.data, split.ctypes.data, refused.ctypes.data, track, busy, n, out.ctypes.data,
                      pcm.ctypes.data if reference else None, C.byref(bad))
        assert not bad.value, 'the sender left other phases than wave_play'
        used = np.flatnonzero(np.any((out[:, 0::2] != 0xbeef) | (out[:, 1::2] != 0xdead), axis=0))
        return out, pcm.astype(np.int32), int(used[-1])*2 + 2


def play(engine, records, slot=0):
    pcm, cost = [], []
    for r in records:
        if r[0] != 0x5756:  # the ColdFire's own render
            pcm += [int(v) << 8 for v in r[8:24]]
            continue
        out, spent = engine.track(r.tolist(), slot)
        assert out is not None and out[::2] == out[1::2]
        pcm += out[::2]
        cost.append(spent/16)
    return np.array([(v ^ 0x800000) - 0x800000 for v in pcm]) >> 8, np.array(cost)


def cases(rig, n=720):
    z, rng = np.arange(n), np.random.default_rng(42)
    for i, label in enumerate(NAMES):
        rows = rig.controls(i, n, det=40, uni=127, wide=97, sub=94, sub2=90, pw=82, pwm=90, pws=100, n2=67, n3=71, n4=74,
                            chor=90, drive=96, rtrg=127, table=(z//113*19) % 128, morph=47, msweep=78, sync=67, wav2=87,
                            mix=49, wid=15, fade=25, bit1=46, bit2=85)
        yield label, rows, 130.8128*(1+.001*z), z % 200 == 0
        yield label + " default", rig.controls(i, n), np.full(n, 110.0), z % 100 == 0
        if i in (3, 4, 5):  # a new wave every block, slow and at once
            for fade in (0, 1, 60, 127):
                rows = rig.controls(i, n, table=(z*37) % 128, wav2=(z*53) % 128, fade=fade, morph=(z*11) % 128, mix=64, wid=(z//50) % 3*30,
                                    n2=67, n3=71, n4=74, rtrg=127)
                yield f"{label} waves TIME {fade}", rows, 55*2**(z/180), z % 7 == 0
    for i, label in enumerate(NAMES + ("model changes",)):
        rows = rng.integers(0, 128, (n, len(FIELDS)), dtype=np.uint8)
        rows[:, 0] = i if i < 6 else rows[:, 0] % 6
        for field in ("table", "wav2", "bit1", "bit2", "drive", "rtrg"):
            rows[::17, FIELDS.index(field)] = 127
        freq = rng.uniform(2, 21800, n)
        freq[0::16], freq[1::16], freq[2::16] = 0, 22000, rng.uniform(20, 200, n//16)
        yield label + " sweep", rows, freq, z % 11 == 0


def main():
    with G.workdir("syntiz-site-") as work:
        rig, site = Rig(work), Site(work)
        engine = site.engine()
        print(len(engine.words), "engine words, no table,", WORDS, "X words a core")
        none = np.zeros(720, np.uint8)
        for label, rows, hz, trig in cases(rig):
            (want,), study = rig.run([rig.prepare(rows, hz, trig)[1]])
            engine.reset()
            records, _, most = site.records(rows, hz, trig, none)
            got, cost = play(engine, records)
            wrong = np.flatnonzero(got != want)
            assert not len(wrong), (label, len(wrong), wrong[:5], got[wrong[:5]], want[wrong[:5]])
            print(f"{label:22} equal  {len(got)} samples  record {most:3}  DSP mean {cost.mean():5.1f} peak {cost.max():5.1f}"
                  f"  (voice.asm {study.means[0]:5.1f}, {study.meter:5.1f})", flush=True)
        # Trigs inside the frame: wave_play in two halves is the reference, and the state either side leaves is the same.
        rng = np.random.default_rng(7)
        for label, rows, hz, trig in cases(rig):
            trig = rng.random(720) < .3
            trig[0] = False  # a first frame with a trig inside is the ColdFire's; the handover is tested below
            records, want, most = site.records(rows, hz, trig, np.where(trig, rng.integers(0, 16, 720), 0), reference=True)
            engine.reset()
            got, cost = play(engine, records)
            error = residual(want, got)
            print(f"{label:22} split {error:6.2f} dB  record {most:3}  DSP peak {cost.max():5.1f}", flush=True)
            assert error < -50
        # A refused lease now and then, and no chorus line left: the ColdFire plays those blocks from the same phases.
        for model in range(6):
            rows, refused = rig.controls(model, 720, n2=67, sub=60), np.arange(720)//240 == 1
            records, want, _ = site.records(rows, 110, none, none, reference=True, refused=refused)
            assert np.array_equal(records[:, 0] == 0x5756, ~refused)
            engine.reset()
            got = play(engine, records)[0].reshape(3, -1)[1:]
            errors = [[residual(w[at:at+320], g[at:at+320]) for at in (0, 960, 3520)] for w, g in zip(want.reshape(3, -1)[1:], got)]
            print(f"{NAMES[model]:22} handed over in a note, at once, 22 and 80 ms on: to the ColdFire "
                  "%.0f %.0f %.0f dB, back %.0f %.0f %.0f dB" % (*errors[0], *errors[1]), flush=True)
            assert max(errors[0][2], errors[1][2]) < -35
        records, want, _ = site.records(rig.controls(2, 90), 110, none[:90], none[:90], busy=3, reference=True)
        assert np.all(records[:, 0] == 0) and np.array_equal(play(engine, records)[0], want)
        # Three choruses and a morph on one core, their frames interleaved: each as if alone.
        z = np.arange(400)
        sent = [site.records(rig.controls(m, 400, n2=67, n3=71, n4=74, chor=110, table=(z*5) % 128, sub=78, pw=32+t*10),
                             130.8*2**(t/12), z % 80 == 0, z*0, track=4+t, busy=min(t, 2))[0] for t, m in enumerate((2, 5, 2, 4))]
        alone = []
        for t in range(4):
            engine.reset()
            alone.append(play(engine, sent[t], t)[0])
        engine.reset()
        together = [[] for _ in range(4)]
        spent = np.zeros(400)
        for b in range(400):
            for t in range(4):
                pcm, cost = play(engine, sent[t][b:b+1], t)
                together[t].append(pcm)
                spent[b] += cost[0]
        for t in range(4):
            np.testing.assert_array_equal(np.concatenate(together[t]), alone[t])
        print(f"ENS, CHOIR, ENS and MORPH on one core: equal to each alone, DSP peak {spent.max():.1f}")


if __name__ == "__main__":
    main()
