"""Render an A/B of all six SYNTIZ models. No firmware or recordings required."""
import argparse
import wave

import numpy as np
from rig import G, NAMES, Rig

BLOCKS = 11025  # four seconds, block aligned
FS = 44100


def phrase(rig, model):
    # One short performance per model, with the same events on both paths.
    notes = [
        [38, 38, 50, 45, 41, 53, 48, 45],
        [50, 53, 57, 60, 62, 57, 53, 55],
        [50, 46, 53, 48],
        [38, 50, 45, 53, 57, 60, 62, 50],
        [50, 57, 53, 48],
        [50, 53, 46, 48],
    ][model]
    t = np.arange(BLOCKS) / BLOCKS
    event = (t * len(notes)).astype(int)
    onset = np.r_[True, np.diff(event) != 0]
    freq = 440 * 2.0**((np.take(notes, event)-69)/12)
    chord = dict(n2=np.take([67, 68, 68, 67], event % 4),
                 n3=71, n4=np.take([74, 75, 76, 74], event % 4))
    patches = [
        dict(det=29, uni=22 + 97*t, wide=80*t, sub=76, sub2=50,
             drive=63 + 38*t, rtrg=127),
        dict(pw=65, pwm=88, pws=56, uni=72, det=43, sub=60, drive=83),
        dict(**chord, pw=105*t, chor=93, drive=73, sub=29, sub2=25),
        dict(table=np.where(t < .5, 40, 96), msweep=39, sync=95*t,
             sub=55, drive=71, rtrg=127),
        dict(table=np.take([8, 48, 88, 108], event % 4), wav2=np.take([24, 44, 80, 52], event % 4),
             mix=64 - 55*np.cos(4*np.pi*t), wid=15, fade=84, bit1=22, bit2=80*t, drive=77),
        dict(**chord, table=np.take([108, 112, 116, 108], event % 4), chor=107,
             drive=91, sub=18, sub2=22),
    ]
    blocks = rig.controls(model, BLOCKS, **patches[model])
    # External audition envelope only, after synthesis. Keep all raw samples
    # (including release gaps) for the numerical comparisons.
    starts = np.append(np.flatnonzero(onset)*16, BLOCKS*16)
    env = []
    for length in np.diff(starts):
        pos = np.arange(length) / FS
        soft = model in (2, 4, 5)
        attack = .034 if soft else .004
        release = .14 if soft else .061
        end = length/FS - (.006 if soft else .033)
        sustain = .92 if soft else .54
        gain = np.minimum(np.clip(pos/attack, 0, 1), np.clip((end-pos)/release, 0, 1))
        env.append(gain * (sustain + (1-sustain)*np.exp(-7*pos)))
    a, packets = rig.prepare(blocks, freq, onset)
    return a, packets, np.concatenate(env)


def residual(a, b):
    return 20*np.log10(max(1.e-12, np.linalg.norm(a-b)) / np.linalg.norm(a))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav")
    args = parser.parse_args()
    clips = []
    with G.workdir("syntiz-ab-") as work:
        rig = Rig(work)
        for i, name in enumerate(NAMES):
            a, packets, env = phrase(rig, i)
            (b,), cost = rig.run([packets])
            error = residual(a, b)
            peak = np.max(np.abs(a-b))
            print(f"{name:5} A {i*9:4.1f} B {i*9+4.5:4.1f}   mean {cost.means[0]} "
                  f"peak {cost.meter}   residual {error:.2f} dB   max {peak}", flush=True)
            assert error < -50
            clips.extend((a*env, b*env))
    gap = np.zeros(FS//2)
    gain = (2**23-1) * 10**(-1/20) / max(np.abs(x).max() for x in clips)
    with wave.open(args.wav, "wb") as out:
        out.setparams((1, 3, FS, 0, "NONE", "PCM"))
        for i, clip in enumerate(clips):
            if i:
                out.writeframes(bytes(3*len(gap)))
            data = np.rint(clip*gain).astype("<i4").view(np.uint8).reshape(-1, 4)
            out.writeframes(data[:, :3].tobytes())


if __name__ == "__main__":
    main()
