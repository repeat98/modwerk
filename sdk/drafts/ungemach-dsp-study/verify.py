"""Compare both channels and meter assembled code under automation and load."""
import numpy as np
from rig import G, Rig


def check(rig, rows, label):
    reference, packets = rig.prepare(rows)
    (audio,), cost = rig.run([packets])
    np.testing.assert_array_equal(reference, audio)
    print(label, "mean", cost.means[0], "peak", cost.meter,
          "signal peak", np.max(np.abs(audio)), flush=True)
    return packets, reference


def stress(rig):
    n = 4096
    i = np.arange(n)
    rng = np.random.default_rng(16)
    rows = rig.controls(n, ptch=rng.integers(4<<8, 125<<8, n),
                        diss=rng.integers(0, 128<<8, n), tone=rng.integers(128, size=n),
                        wave=rng.integers(0, 128<<8, n), rate=rng.integers(128, size=n),
                        move=rng.integers(128, size=n), sprd=rng.integers(4, size=n),
                        dirt=rng.integers(128, size=n), pnch=rng.integers(128, size=n),
                        sync=rng.integers(65536, size=n), trig=i%13 == 0,
                        frames=np.where(i%101 == 0, 202, 1))
    check(rig, rows, "random")
    # Keep both punch envelopes high past the fade and exercise the soft knee.
    hot = rig.controls(8192, ptch=4<<8, diss=0, tone=127, wave=0, sprd=3, dirt=0,
                       move=0, pnch=127, trig=1)
    _, loud = check(rig, hot, "repeated punch")
    assert np.abs(loud).max() > 24575
    for p in (4, 28, 99, 124):
        rows = rig.controls(n, ptch=p<<8, diss=(i%128)<<8, tone=127, wave=(127<<8)*(i//512%2),
                            rate=63, move=127, sprd=3, dirt=127, pnch=127, trig=i%91 == 0)
        check(rig, rows, f"DIRT + PNCH at {p}")


def isolation(rig):
    n = 384
    i = np.arange(n)
    packets, expected = [], []
    for track in range(8):
        rows = rig.controls(n, ptch=(80 + track*5)<<8, wave=(i//64%2)*(127<<8),
                            sprd=track%4, tone=120, dirt=97, pnch=127, trig=i%64 == 12)
        p, ref = check(rig, rows, f"solo {track}")
        packets.append(p)
        expected.append(ref)
    mixed, cost = rig.run(packets, seed=0x65a55a)
    for track, solo in enumerate(expected):
        np.testing.assert_array_equal(mixed[track], solo)
    assert set(cost.meters) == {0, 1}
    print("Four tracks per core, means", cost.means, "peaks", cost.meters)
    assert cost.meter <= 4*250


def main():
    with G.workdir("ug-test-") as work:
        rig = Rig(work)
        (silent,), cost = rig.run([np.zeros((10, 32), np.uint16)])
        assert not silent.any() and cost.meter < 4
        print("Rest", cost.meter)
        stress(rig)
        isolation(rig)


if __name__ == "__main__":
    main()
