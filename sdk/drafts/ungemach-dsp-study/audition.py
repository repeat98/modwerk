"""Render four original / DSP pairs at the same stereo level, without firmware."""
import argparse
import wave

import numpy as np
from rig import G, Rig

BLOCKS = 16538
FS = 44100
FRAMES = 6 * FS


def phrases(rig):
    t = np.arange(BLOCKS) * 16 / FS
    u = t / 6
    sweep = .5 - .5*np.cos(2*np.pi*u)
    # Replayed test transport at 120 BPM. The voice only sees sync_phase.
    beat = 2*t
    trig = np.diff(np.floor(beat), prepend=-1) > 0
    yield "Default", rig.controls(BLOCKS)
    yield "Width and dissonance", rig.controls(
        BLOCKS, ptch=34<<8, diss=(4+110*sweep)*256, tone=88+30*sweep,
        wave=(20+86*u)*256, rate=53, move=99, sprd=np.floor(4*u), dirt=30)
    yield "Feedback", rig.controls(
        BLOCKS, ptch=18<<8, diss=73<<8, tone=107, wave=82<<8, sprd=3,
        rate=45, dirt=np.minimum(127, 10+155*u))
    yield "Pulse and punch", rig.controls(
        BLOCKS, ptch=np.take([28, 28, 42, 34, 28, 52], np.floor(t).astype(int))*256,
        diss=23<<8, tone=48, wave=66<<8, sprd=3, rate=100, move=93,
        dirt=61, pnch=121, sync=(beat % 1)*65536, trig=trig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav")
    args = parser.parse_args()
    clips = []
    with G.workdir("ug-listen-") as work:
        rig = Rig(work)
        for i, (name, rows) in enumerate(phrases(rig)):
            a, packets = rig.prepare(rows)
            (b,), cost = rig.run([packets])
            bad = np.flatnonzero((a != b).any(axis=1))
            print(f"{name:22} A {13*i:4.1f} B {13*i+6.5:4.1f}   mean {cost.means[0]} "
                  f"peak {cost.meter}   different frames {len(bad)} {bad[:1]} "
                  f"signal peak {np.max(np.abs(a))}", flush=True)
            np.testing.assert_array_equal(a, b)
            assert np.any(a[:, 0] != a[:, 1])
            clips.extend((a[:FRAMES], b[:FRAMES]))
    gain = (2**23-1) * 10**(-1/20) / max(np.abs(x).max() for x in clips)
    # Only taper the last 50 ms, after the raw comparison.
    env = np.ones((FRAMES, 1))
    env[-FS//20:, 0] = np.linspace(1, 0, FS//20)
    with wave.open(args.wav, "wb") as out:
        out.setparams((2, 3, FS, 0, "NONE", "PCM"))
        for i, clip in enumerate(clips):
            if i:
                out.writeframes(bytes(6*(FS//2)))
            data = np.ascontiguousarray(np.rint(clip*env*gain), "<i4").view(np.uint8).reshape(-1, 4)
            out.writeframes(data[:, :3].tobytes())


if __name__ == "__main__":
    main()
