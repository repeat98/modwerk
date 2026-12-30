"""Tape Echo's DSP56300 tables. Original pedal model by Jannik Aßfalg, MIT."""

import math

FS = 44100
DIVISIONS = (3, 4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 72)
GAIN = 10 ** (-5.6 / 20) / 10 ** ((5.44 - 14) / 20)


def q(x):
    return min(8388607, max(-8388608, round(x * 8388608))) & 0xFFFFFF


def wet(mix, feedback):
    """Output gain only. Keep the high-feedback voice at its original level."""
    x = mix / 127
    raised = 10 ** (6 / 20) * x * x * (1.30 - 0.30 * x**5)
    t = min(1, max(0, (feedback - 64) / 20))
    return raised + (min(1, mix / 64) - raised) * t * t * (3 - 2 * t)


def flutter():
    # The first 128 rate changes of the original flutter generator, looped.
    phase, rate, rng = 751934170, 973915, 0x6D2B79F5
    target = rate
    for _ in range(128):
        while True:
            rate += int((target - rate) / 16)
            phase += 16 * rate
            wrap = phase >= 2**32
            if wrap:
                phase -= 2**32
                rng ^= (rng << 13) & 0xFFFFFFFF
                rng ^= rng >> 17
                rng ^= (rng << 5) & 0xFFFFFFFF
                target = 779132 + (rng & 0x3FFFF)
            for _ in range(16):
                rng = (1664525 * rng + 1013904223) & 0xFFFFFFFF
            if wrap:
                break
        yield target


def tone(speed, age):
    # Same 4/8.4 kHz fit as generate_tables.py. Interpolate the grid on DSP.
    def loss(f, fc, quality):
        u = math.tan(math.pi * f / FS) / math.tan(math.pi * fc / FS)
        return (1 - u * u) ** 2 + (u / quality) ** 2

    f2 = min(8000 / max(age, 0.001) ** 0.46, 0.45 * FS)
    v = [math.tan(math.pi * f / FS) ** 2 for f in (4000, 8400)]
    d = [
        loss(f, 1516 * speed, 0.7)
        * loss(f, f2, 0.5)
        * loss(f, 11500, 0.707)
        * (1 - 0.5 * math.sin(math.pi * f / FS) ** 2) ** 2
        - 1
        for f in (4000, 8400)
    ]
    b = (d[1] / v[1] - d[0] / v[0]) / (v[1] - v[0])
    x = math.sqrt(b)
    quality = 1 / math.sqrt(max(2, 2 + (d[0] / v[0] - b * v[0]) / x))
    w = 2 * math.atan(1 / math.sqrt(x))
    c, a = math.cos(w), math.sin(w) / (2 * quality)
    return (
        q(GAIN * (1 - c) / 2 / (1 + a)),
        q(2 * c / (1 + a) - 1),
        q((a - 1) / (1 + a)),
    )


def coefficients():
    # 0 record transfer, 257 sine, 514 flutter, 642 feedback, 770 mix,
    # 898 taper, 919 divisions, 931 FIR, 992 tone, 1424 hiss.
    for i in range(257):
        yield q(math.tanh(1.7 * i / 64 / (1 + 0.4 * i / 64)) / 1.7 / 4)
    for i in range(257):
        yield q(math.sin(2 * math.pi * i / 256))
    yield from flutter()
    for i in range(128):
        yield q(2.3 * (i / 127) ** 2.26 / GAIN / 2)
    for i in range(128):
        yield q(wet(i, 0) / 2)
    for i in range(21):
        t = i / 20
        yield q(t * t * (3 - 2 * t))
    yield from DIVISIONS

    # Symmetric 61-tap decimator for the archive. DC gain is one.
    def kernel(i):
        s = math.pi * i / 6
        return (math.sin(s) / s if i else 1) * (
            0.42
            + 0.5 * math.cos(math.pi * i / 30)
            + 0.08 * math.cos(2 * math.pi * i / 30)
        )

    fir = [kernel(i) for i in range(-30, 31)]
    for v in fir:
        yield q(v / sum(fir))
    for age in range(9):
        for speed in range(16):
            yield from tone(min(8, 1 + speed / 2), min(127, age * 16) / 127)
    for i in range(128):
        yield round(round((1e-6 + 4e-6 * (i / 127) ** 2) * (1 << 26)) / 32)


TABLE = tuple(coefficients())
assert len(TABLE) == 1552
