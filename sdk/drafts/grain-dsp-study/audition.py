"""Render four Grain A/B pairs using original synthetic stereo sources."""
import argparse
import wave

import numpy as np
from rig import G, Rig

FS = 44100
FRAMES = FS*6
BLOCKS = (FRAMES+15)//16


def source(kind):
    # All sounds are generated here. Use the same PCM bytes for A and B.
    length = (14336, 8192, 88200, 16384)[kind]
    t = np.arange(length)/FS
    phase = 2*np.pi*t
    rng = np.random.default_rng(501)
    channels = []
    for side in (-1, 1):
        if kind == 0:
            # Glassy D minor pluck with a soft stereo fifth above it.
            x = sum(np.sin(phase*hz*(1+.0018*side*i) + .4*i)*np.exp(-(3+i)*t)
                    for i, hz in enumerate((146.83, 220, 293.66, 349.23, 659.25)))
            x += .3*np.sin(phase*880 + 2.4*np.sin(phase*(220+side)))*np.exp(-14*t)
        elif kind == 1:
            # Falling drum with a noisy rim 57 ms later.
            x = np.sin(phase*65.4 + 19*(1-np.exp(-65*t)))*np.exp(-17*t)
            a = np.maximum(0, t-.057)
            rim = .33*np.sin(2*np.pi*a*(681+side*7)) + .29*rng.normal(size=len(t))
            x += (a > 0)*rim*np.exp(-56*a)
            x += .22*rng.normal(size=len(t))*np.exp(-92*t)
        elif kind == 2:
            # A two-second bowed tone with moving formants.
            ph = phase*110 + .71*np.sin(phase*4.3)
            x = sum(np.sin(k*ph + .04*k*side) *
                    (.9/k + .28*np.exp(-((k-6-2*np.sin(phase*.71))**2)/5))
                    for k in range(1, 17))
        else:
            # Muted metallic chord for the six overlapping square grains.
            x = sum(np.sin(phase*hz + (.1+.8*t)*np.sin(phase*hz*2.01 + side))
                    for hz in (110, 164.81, 261.63, 329.63))
            x *= .65+.35*np.sin(phase*3.1)
        x *= np.minimum(1, t*900)*np.clip((length/FS-t)*90, 0, 1)
        channels.append(x)
    stereo = np.column_stack(channels)
    return np.rint(stereo*(11500, 17200, 14500, 8900)[kind]/np.max(abs(stereo))).astype(np.int16)


def examples(rig):
    t = np.arange(BLOCKS)*16/FS
    beat = (2*t).astype(int)
    trig = np.diff(beat, prepend=-1) != 0
    sweep = .5-.5*np.cos(t*2*np.pi/6)
    yield "Hann cloud", rig.controls(
        BLOCKS, size=72, dens=124, pos=(12+60*sweep)*256,
        speed=np.take([1, 1, .74915354, 1.122462], beat//3),
        direction=31, spray=40, pan=105, shape=0, edge=0)
    yield "Tri drum", rig.controls(
        BLOCKS, size=39, dens=106, pos=0, speed=np.take([1, .5, 1.498307, 2], beat%4),
        spray=10, scan=16, pan=60, direction=18, shape=1, edge=1, trig=trig)
    yield "Perc bow", rig.controls(
        BLOCKS, size=57, dens=101, sync=1, pos=64<<8, spray=2,
        speed=np.take([1, 1.189207, 1.498307, 1.33484, 1.122462, 1], beat//2),
        direction=64, pan=110, shape=2, edge=2, trig=trig)
    yield "Square bounce", rig.controls(
        BLOCKS, size=111, dens=127, sync=1, pos=112<<8, spray=117, scan=-24,
        speed=np.take([.5, 1, .74915354, 1.498307], beat//3),
        direction=92, pan=127, shape=3, edge=3)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav")
    args = parser.parse_args()
    clips = []
    with G.workdir("grain-listen-") as work:
        rig = Rig(work)
        for i, (name, rows) in enumerate(examples(rig)):
            a, packets, n = rig.prepare(source(i), rows, width=2 if i < 2 else 3)
            # All listening examples must stay entirely on the DSP.
            assert packets is not None and len(packets)-n == len(rows)
            (b,), cost = rig.run([packets])
            assert not b[:16*n].any()
            b = b[16*n:]
            np.testing.assert_array_equal(a, b)
            assert np.any(a[:, 0] != a[:, 1])
            voices = np.max(np.count_nonzero(packets[n:, 7:13], axis=1))
            print(f"{name:15} A {13*i:4.1f} B {13*i+6.5:4.1f} voices {voices} "
                  f"DSP peak {cost.meter} signal peak {np.max(abs(a))} "
                  f"rms {np.sqrt(np.mean(a.astype(float)**2)):.0f}", flush=True)
            clips.extend((a[:FRAMES], b[:FRAMES]))
    gain = (2**23-1) * 10**(-1/20) / max(np.abs(x).max() for x in clips)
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
