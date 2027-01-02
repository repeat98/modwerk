"""Render mono and chord pairs, with one common gain throughout the file."""
import argparse
import math
import wave
from pathlib import Path

import numpy as np

from reference import Reference, build
from dsp import G, assemble, run

RATE = 44100
BLOCKS = RATE * 4 // 16
# PTCH is in semitones, 64 = C4. The second number is the CHRD byte.
PARTS = (
    ("Mono bass", 1, [(40, 0), (40, 0), (47, 0), (50, 0),
                      (43, 0), (52, 0), (38, 0), (40, 0)]),
    ("Mono glide + feedback", 1, [(59, 0), (66, 0), (71, 0), (69, 0),
                                  (62, 0), (66, 0), (57, 0), (59, 0)]),
    ("Four-note keys", 4, [(52, 20), (48, 29), (45, 28), (47, 25)]),
    ("Four-note stabs", 4, [(52, 20), (52, 21), (55, 40), (50, 32),
                            (48, 28), (55, 41), (47, 24), (52, 20)]),
)


def phrase(engine, case):
    _, voices, notes = PARTS[case]
    voice = Reference(engine, voices, attack=(2, 4, 17, 1)[case],
                      release=(26, 34, 47, 29)[case])
    if case == 1:
        voice.legato()
    audio, controls, counts = [], [], []
    for i, (pitch, chord) in enumerate(notes):
        length = (i+1)*BLOCKS//len(notes) - len(controls)
        gate = (0.66, 1.0, 0.83, 0.28)[case]
        if i == len(notes)-1:
            gate = min(gate, 0.58)
        voice.u.mem_write(voice.lane + 11, bytes([chord]))
        for j in range(length):
            t = len(controls) / (BLOCKS-1)
            raw = (
                [pitch, 12, 21 + round(t*33), 64, 13, 30],
                [pitch, 28, 29, 66, round(t*127), 0],
                [pitch, 36, 16, 64, 4, 52],
                [pitch, 12, 38 + round(t*20), 64, 42, 24],
            )[case]
            voice.params = raw
            # The glide phrase changes PTCH on a held note. A new START
            # would snap to the next root.
            trigger = j == 0 and (case != 1 or i == 0)
            samples, block = voice.play(start=trigger, release=j == round(length*gate),
                                        glide=48 if case == 1 else 0)
            audio.append(samples)
            controls.append(block)
            counts.append(voice.cost)
    if case == 1:
        # Merely setting GLIDE with LEG off still gives instantaneous steps.
        assert len({b.notes[0].inc for b in controls if b.notes[0]}) > 100
    return np.concatenate(audio), controls, counts


def compare(engine, asm, image, case):
    name, voices, _ = PARTS[case]
    original, blocks, costs = phrase(engine, case)
    output, meter = run(asm, image, blocks)
    active = max(sum(n is not None for n in b.notes) for b in blocks)
    assert active == voices and np.max(np.abs(original)) > 10000
    delta = output - original
    ratio = np.linalg.norm(delta) / np.linalg.norm(original)
    level = 20 * math.log10(np.linalg.norm(output) / np.linalg.norm(original))
    residual = 20 * math.log10(ratio) if ratio else -math.inf
    peak = np.max(np.abs(delta)) / 256
    print(f"{name}: DSP {meter.means[0]} mean, {meter.meter} peak, "
          f"CF {max(costs)} peak instructions/block, {np.count_nonzero(delta)} differences, "
          f"max {peak:.0f} LSB, residual {residual:.2f} dB, level {level:+.6f} dB", flush=True)
    assert peak <= 1 and (voices > 1 or peak == 0)
    return original, output


def render(path):
    engine = build([])
    parts = []
    with G.workdir("fm-ab-") as tmp:
        asm, image = assemble(tmp)
        for case in range(len(PARTS)):
            for samples in compare(engine, asm, image, case):
                parts.extend([samples, np.zeros(RATE//2)])
    buf = np.concatenate(parts[:-1])
    assert np.max(abs(buf)) < 2**23
    pcm = np.rint(buf * (2**23 * 0.8 / np.max(abs(buf)))).astype("<i4")
    with wave.open(str(path), "wb") as w:
        w.setparams((1, 3, RATE, 0, "NONE", "NONE"))
        w.writeframes(pcm.view("u1").reshape((-1, 4))[:, :3].tobytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path)
    render(parser.parse_args().wav)
