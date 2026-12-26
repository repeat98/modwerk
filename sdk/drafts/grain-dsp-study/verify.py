"""Exercise Grain controls, cache boundaries and four tracks per core."""
import numpy as np
from rig import G, Rig


def check(rig, sample, rows, label, expected=None, **options):
    ref, packets, n = rig.prepare(sample, rows, **options)
    # Rig.prepare also checks all audio that the ColdFire takes over.
    active = len(packets)-n if packets is not None else 0
    assert active == (len(rows) if expected is None else expected), (label, active)
    if not active:
        return
    (audio,), cost = rig.run([packets])
    assert not audio[:16*n].any()
    np.testing.assert_array_equal(ref[:16*active], audio[16*n:])
    print(label, "resident blocks", active, "peak", cost.meter, flush=True)
    return audio, packets


def stress(rig):
    rng = np.random.default_rng(42)
    n = 1536
    z = np.arange(n)
    for edge in range(4):
        for width, channels, length in ((2, 1, 64), (3, 2, 4097)):
            sample = rng.integers(-32768, 32768, (length, channels), dtype=np.int16)
            rows = rig.controls(n, sync=1, tempo24=3600, shape=z//97%4, size=112,
                                pan=127, dens=127, spray=127, scan=-64, trig=z%190 == 0,
                                edge=edge, speed=rng.uniform(.5, 2, n))
            check(rig, sample, rows, f"edge {edge}, {width*8} bit, {channels} ch",
                  width=width, page=31)
    # Switch EDGE while grains are already past STOP and change the
    # speed under them, then compare the silent run and the re-entry.
    for size in (64, 4096):
        sample = rng.integers(-32768, 32768, (size, 2), dtype=np.int16)
        rows = rig.controls(n, sync=z%2, tempo24=3600, shape=z//97%4,
                            size=rng.integers(128, size=n), pan=127, dens=127,
                            spray=127, scan=-64, trig=z%190 == 0, edge=z//87%4,
                            speed=rng.uniform(.5, 2, n))
        check(rig, sample, rows, f"live edge changes, {size} frames")
    sample = rng.integers(-32768, 32768, (16384, 2), dtype=np.int16)
    rows = rig.controls(n, speed=np.take([.5, 1, 2], z%3), direction=127,
                        shape=3, size=99, pan=0, edge=3, spray=0, pos=0, trig=z < 6)
    check(rig, sample, rows, "reverse and simultaneous reflections")
    rows[:, 6] = 127
    check(rig, sample[:64], rows, "six panned grains at both edges")
    check(rig, sample, rows, "missing page", missing=5, expected=0)
    check(rig, sample[:2], rows, "tiny source", expected=0)
    # A two-second sample. Jump out of the resident window while voices
    # are still playing and confirm continuity through the CPU handoff.
    long = np.tile(sample, (6, 1))[:88200]
    rows = rig.controls(n, speed=rng.uniform(.5, 2, n), direction=64,
                        shape=2, size=41, spray=0, pos=np.where(z < 555, 64, 112)<<8,
                        trig=(z == 0) | (z == 555))
    check(rig, long, rows, "long sample, position jump", expected=555, width=3)
    rows[:, 0] = 64 << 8
    check(rig, long, rows, "long sample, stationary")


def isolation(rig):
    rng = np.random.default_rng(51)
    z = np.arange(600)
    expected, inputs = [], []
    for i in range(8):
        sample = rng.integers(-26000, 26000, (4096, 2), dtype=np.int16)
        rows = rig.controls(len(z), size=122, shape=i%4, direction=18*i,
                            speed=.5+.2*i, pan=127, edge=3, trig=z < 6)
        audio, p = check(rig, sample, rows, f"solo {i}")
        assert np.max(np.count_nonzero(p[:, 7:13], axis=1)) == 6
        expected.append(audio)
        inputs.append(p)
    actual, cost = rig.run(inputs, seed=0x65a55a)
    for a, b in zip(expected, actual):
        np.testing.assert_array_equal(a, b)
    print("Four tracks per core, peaks", cost.meters)
    assert set(cost.meters) == {0, 1} and cost.meter < 1000


def main():
    with G.workdir("grain-test-") as work:
        rig = Rig(work)
        (quiet,), cost = rig.run([np.zeros((10, 32), np.uint16)])
        assert not quiet.any() and cost.meter < 4
        print("Rest", cost.meter)
        stress(rig)
    with G.workdir("grain-four-") as work:
        isolation(Rig(work, 4096))


if __name__ == "__main__":
    main()
