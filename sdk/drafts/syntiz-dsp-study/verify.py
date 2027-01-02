"""Cross-check DSP output, memory isolation and cost without an OS image."""
import numpy as np

from audition import residual
from rig import FIELDS, G, NAMES, Rig


def compare(rig, ctrl, freq, onset, label, limit=-50):
    a, words = rig.prepare(ctrl, freq, onset)
    (b,), cost = rig.run([words])
    error = residual(a, b)
    assert np.max(np.abs(a)) > 10000 and error < limit, (label, error)
    assert not np.any(b[np.repeat(words[:, 1] == 0, 16)])
    print(f"{label:16} {error:6.2f} dB   mean {cost.means[0]}   peak {cost.meter}", flush=True)
    return words, b, cost


def stress(rig):
    n = 720
    z = np.arange(n)
    for i, label in enumerate(NAMES):
        rows = rig.controls(i, n, det=40, uni=127, wide=97, sub=94, sub2=90, pw=82,
                            pwm=90, pws=100, n2=67, n3=71, n4=74, chor=90,
                            drive=96, rtrg=127, table=(z//113*19) % 128, morph=47,
                            msweep=78, sync=67, wav2=87, mix=49, wid=15, fade=25,
                            bit1=46, bit2=85)
        _, _, cost = compare(rig, rows, 130.8128*(1+.001*z), z % 200 == 0, label, -60)
        assert cost.meter < 250

    # A new control record every block. Include silent notes, table 31 to 0,
    # hard sync, one-bit crush, retriggers and notes near the Nyquist cutoff.
    rng = np.random.default_rng(42)
    for i, label in enumerate(NAMES + ("model changes",)):
        rows = rng.integers(0, 128, (n, len(FIELDS)), dtype=np.uint8)
        rows[:, 0] = i if i < 6 else rows[:, 0] % 6
        for field in ("table", "wav2", "bit1", "bit2", "drive", "rtrg"):
            rows[::17, FIELDS.index(field)] = 127
        freq = rng.uniform(2, 21800, n)
        freq[0::16] = 0
        freq[1::16] = 22000
        freq[2::16] = rng.uniform(20, 200, n//16)
        compare(rig, rows, freq, z % 11 == 0, label + " sweep")


def isolation(rig):
    n = 320
    z = np.arange(n)
    packets, expected = [], []
    for track in range(8):
        rows = rig.controls(2, n, n2=67, n3=71, n4=74, pw=32+track*10,
                            chor=110, drive=83, sub=78, sub2=90, rtrg=127)
        freq = 130.8128 * 2**((track + z//80)/12)
        _, words = rig.prepare(rows, freq, z % 80 == 0)
        packets.append(words)
        (solo,), _ = rig.run([words])
        expected.append(solo)
    mixed, cost = rig.run(packets, seed=0x65a55a)
    for track, solo in enumerate(expected):
        np.testing.assert_array_equal(mixed[track], solo)
    assert set(cost.meters) == {0, 1}
    print("Four ENS tracks per core, means", cost.means, "peaks", cost.meters)
    assert cost.meter < 4*250


def main():
    with G.workdir("syntiz-test-") as work:
        rig = Rig(work)
        (silent,), cost = rig.run([np.zeros((10, 32), np.uint16)])
        assert not silent.any() and cost.meter < 4
        print("Rest", cost.meter)
        stress(rig)
        isolation(rig)


if __name__ == "__main__":
    main()
