"""A = published CX mono kernel, B = DSP. Write paired 24-bit mono WAV."""
import argparse
import math
import wave
from pathlib import Path

import numpy as np
from coldfire import reference
from voice import G, Frame, assemble, run

RATE = 44100
RATIOS = {0: 64, 8: 128, 17: 192, 25: 256, 26: 259, 34: 320, 39: 362, 42: 384,
          51: 448, 59: 512, 60: 515, 76: 640, 93: 768, 110: 896, 127: 1024}
CASES = (
    ("Folded bass", [36, 36, 43, 39, 36, 48, 34, 36], 25, 127),
    ("Bell decay", [72, 79, 74, 82, 77, 74], 110, 50),
    ("Dual morph and PWM", [48, 55, 60, 58], 42, 127),
    ("Feedback", [45, 52, 48, 43], 39, 127),
)


def controls(case, t):
    # CAR, MOD, INDX, FDBK, PWM, MIX, FOLD, SYMM. t spans the whole phrase.
    sweep = (1 - math.cos(math.tau*t)) / 2
    if case == 0:
        return 0, 0, 12, 0, 64, 0, round(4+103*t), 77
    if case == 1:
        return 0, 0, 71, 0, 64, 0, 7, 64
    if case == 2:
        return (round(127*t), round(127*sweep), 20, 0, round(16+92*t),
                round(12+35*sweep), 18, 60)
    return 17, 79, 37, round(30+97*t), 55, 16, 29, 66


def phrase(case):
    _, notes, rato, dec = CASES[case]
    ratio = RATIOS.get(rato, 64 + rato*960//127)
    total = round(RATE * 3.2 / 16)
    frames = []
    for i, note in enumerate(notes):
        ci = round((440 * 2**((note-69)/12)) * 2**32 / RATE)
        mi = (ci >> 8) * ratio & 0xffffffff
        blocks = (i+1)*total//len(notes) - len(frames)
        env = 1 << 24
        for j in range(blocks):
            car, mod, index, fb, pw, mx, fold, sym = controls(case, len(frames)/(total-1))
            if not j:
                pwm, mix = pw << 8, mx << 8
            else:
                pwm += ((pw << 8) - pwm) >> 3
                mix += ((mx << 8) - mix) >> 3
                if dec < 127:
                    tau = dec + (max(0, dec-32)**2 * 143 >> 8)
                    env = max(0, env - max(1, (env >> 12)*(380400//tau) >> 8)) if dec else 0
            depth = (index*2628)*(env >> 12) >> 12
            # One shared synthetic gate with soft edges, no effects or mastering.
            age = (j+1)*16/RATE
            tail = (blocks-1-j)*16/RATE
            decay = (0.95, 4.1, 0.6, 0.9)[case]
            gain = round(32768 * min(1, age/0.004, tail/0.055) * math.exp(-decay*age))
            frames.append(Frame(ci, mi, depth, fb, fold << 8, mix, pwm, car, mod,
                                sym or 64, gain, not j))
    return frames


def compare(tmp, asm, image, case):
    frames = phrase(case)
    a = reference(tmp, frames)
    b, meter = run(asm, image, frames)
    error = np.linalg.norm(b-a) / np.linalg.norm(a)
    db = 20*math.log10(error) if error else -math.inf
    level = 20*math.log10(np.linalg.norm(b) / np.linalg.norm(a))
    print(f"{CASES[case][0]:20} {meter.means[0]:5.1f} avg {meter.meter:5.1f} peak"
          f"  residual {db:6.1f} dB  level {level:+.4f} dB", flush=True)
    return a, b


def render(path):
    parts = []
    with G.workdir("cx-") as tmp:
        asm, image = assemble(tmp)
        for case in range(len(CASES)):
            a, b = compare(Path(tmp), asm, image, case)
            parts.extend((a, np.zeros(round(RATE*0.3)), b, np.zeros(round(RATE*0.8))))
    samples = np.concatenate(parts[:-1])
    assert np.max(abs(samples)) < 2**23
    # Keep gain identical across the whole file, including between patches.
    pcm = np.rint(samples * (2**23 * 0.8 / np.max(abs(samples)))).astype("<i4")
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 3, RATE, 0, "NONE", "NONE"))
        w.writeframes(pcm.view("u1").reshape((-1, 4))[:, :3].tobytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path)
    render(parser.parse_args().wav)
