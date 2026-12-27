"""Offline listening reference for a single HANDCLAP trig, at the OT sample rate."""
import json
import math
import random
import struct
import sys
import wave
from pathlib import Path

RATE = 44100
CONTROLS = json.loads(Path(__file__).with_name("octamod.module.json").read_text())["controls"]
DEFAULTS = {c["name"]: c["default"] for c in CONTROLS}


def hit(seed=0, **changes):
    knobs = DEFAULTS | changes
    if knobs.keys() != DEFAULTS.keys():
        raise ValueError("Unknown parameter")
    for c in CONTROLS:
        if not 0 <= knobs[c["name"]] < c["count"]:
            raise ValueError(c["name"])
    k = {name: value / 127 for name, value in knobs.items()}
    rng = random.Random(0 if knobs["FIXD"] else seed)
    starts = [0]
    for _ in range(knobs["CLPS"]):
        gap = (.004 + .026 * k["SPRD"]) * (1 + rng.uniform(-.38, .38) * k["RAND"])
        starts.append(starts[-1] + round(RATE * gap))
    # A damped complex pole pair picks out the hollow palm sound.
    radius = math.exp(-math.pi * (1050 - 950 * k["RES"]) / RATE)
    angle = 2 * math.pi * 540 * 4 ** k["PITC"] / RATE
    a, b = radius * math.cos(angle), radius * math.sin(angle)
    gain = math.sqrt(1 - radius * radius)
    bright = 1 - math.exp(-2 * math.pi * 950 * 12 ** k["TONE"] / RATE)
    fall = math.exp(-1 / (RATE * (.018 + .19 * k["DEC"] ** 2)))
    crack = math.exp(-1 / (RATE * .0036))
    x = y = low = prev = strike = tail = 0.
    frames = []
    for i in range(starts[-1] + round(9 * (.018 + .19 * k["DEC"] ** 2) * RATE)):
        if i in starts:
            strike = .2 + .92 * k["SNAP"]
        if i == starts[-1]:
            tail = .54 * k["TAIL"]
        noise = rng.uniform(-1, 1)
        low += bright * (noise - low)
        x, y = a*x - b*y + gain*low, b*x + a*y
        signal = low*.54 + k["BODY"]*x + k["AIR"]*.27*(noise-prev)
        frames.append(round(28000 * math.tanh(signal * (strike + tail))))
        prev = noise
        strike *= crack
        tail *= fall
    return frames


if __name__ == "__main__":
    with wave.open(sys.argv[1], "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", ""))
        for i, patch in enumerate([{}, dict(CLPS=0, DEC=12, TAIL=20),
                                   dict(CLPS=3, SPRD=99, RAND=95, DEC=86),
                                   dict(PITC=90, BODY=120, RES=110, AIR=90)]):
            frames = hit(i, **patch) + [0] * (RATE // 4)
            output.writeframes(struct.pack(f"<{len(frames)}h", *frames))
