"""Regression, cost and instance isolation tests. No stock image or hardware."""
from dataclasses import replace
from pathlib import Path

import numpy as np
from coldfire import reference
from voice import G, Frame, assemble, instance, measure, run


def stress(track, blocks=512):
    """Align the expensive paths, then vary pitch, control extremes and resets."""
    frames = []
    for i in range(blocks):
        moving = i >= 128
        c = (i*3 + track) % 128
        m = (i*5 + 2*track) % 128
        frames.append(Frame(
            ci=43218884 + track*174311,
            mi=((i % 7 + 1)*2341539 + track*123456 if moving else 34232355 + track*273738),
            index=225610, fb=m if moving else 0,
            car=c if moving else 32, mod=m if moving else 100,
            pwm=((i*8191 + track) % 32513 if moving else 12930),
            mix=c << 8, fold=m << 8 if moving else 32000, sym=c or 64,
            reset=i % 61 == 0))
    return frames


def main():
    with G.workdir("cx-check-") as tmp:
        asm, image = assemble(tmp)
        # The cost of the old audio kernel excludes its upstream control work.
        for patch, frames in (("sine", [Frame(), Frame(reset=False)]), ("heavy", stress(0, 16))):
            counts = []
            reference(Path(tmp), frames, counts)
            print(f"ColdFire {patch} {min(counts)}..{max(counts)} instructions/16 samples")

        # Exact sustained sine feedback catches even one lost phase carry.
        for f in (Frame(ci=43218884, mi=34232355, index=225610, fb=127),
                  Frame(ci=7474454, mi=30001123, index=90123, mod=91, pwm=10752)):
            frames = [f] + [replace(f, reset=False)]*255
            output, result = run(asm, image, frames)
            np.testing.assert_array_equal(output, reference(Path(tmp), frames))
            print(f"CAR {f.car} MOD {f.mod} FB {f.fb} exact, peak {result.meter}")

        # Exercise both sides of the low-frequency reciprocal switch.
        for dt in (0, 1, 21, 64, 128, 129, 30000):
            frames = [Frame(mi=(dt << 16) + 77, index=75000, mod=87, reset=i == 0)
                      for i in range(32)]
            orig = reference(Path(tmp), frames)
            output, _ = run(asm, image, frames)
            assert np.max(np.abs(output - orig)) <= 8*256, dt

        # Moving PWM, morph transitions, feedback, steep asymmetry and fold.
        voices = [stress(t) for t in range(4)]
        solo = []
        for frames in voices:
            output, result = run(asm, image, frames)
            assert np.max(np.abs(output)) <= 0x410000 and np.std(output) > 10000
            solo.append(result.outputs[0])
            assert result.meter < 270, result.meter
            orig = reference(Path(tmp), frames)
            relative = np.linalg.norm(output-orig) / np.linalg.norm(orig)
            print(f"moving peak {result.meter}, mean {result.means[0]}, "
                  f"relative error {20*np.log10(relative):.2f} dB")
            assert relative < 0.05

        both = measure(asm, image, [instance(v, c) for c in (0, 1) for v in voices],
                       dirty=0x6ac9c3)
        assert both.outputs == solo + solo
        assert set(both.meters) == {0, 1}
        print(f"four per core, peaks {both.meters}, means {both.means}")
        assert both.meter < 4*270

        # Four simultaneous retriggers into deliberately costly control combinations.
        synced = [replace(voices[0][0], pwm=30000 if i % 2 else 100, reset=True,
                          mi=34232355+i*83437, mod=65+i%61, car=1+i%63) for i in range(128)]
        peak = measure(asm, image, [instance(synced) for _ in range(4)])
        assert peak.outputs == [peak.outputs[0]]*4
        print(f"four in sync {peak.meter}, per voice {peak.meter/4:.2f}")
        assert peak.meter < 4*280


if __name__ == "__main__":
    main()
