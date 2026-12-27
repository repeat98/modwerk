"""Mackity's per-rate constants for fx_mackity.c, from upstream's formulas
(upstream/MackityProc.cpp lines 18-45), computed in double precision and
printed as float literals with 9 significant digits (round-trips float32).

    python3 gen_constants.py 48000 44100
"""
import math
import struct
import sys

IIR_A, IIR_B = 0.001860867, 0.000287496
FC, Q_A, Q_B = 19160.0, 0.431684981684982, 1.1582298


def f32(v):
    return struct.unpack("<f", struct.pack("<f", v))[0]


def lit(v):
    return f"{f32(v):.9e}f"


def biquad(fs, q):
    k = math.tan(math.pi * FC / fs)
    norm = 1.0 / (1.0 + k / q + k * k)
    b0 = k * k * norm
    return b0, 2.0 * b0, 2.0 * (k * k - 1.0) * norm, (1.0 - k / q + k * k) * norm


def block(fs):
    scale = fs / 44100.0
    a0, a1, aa1, aa2 = biquad(fs, Q_A)
    b0, b1, ba1, ba2 = biquad(fs, Q_B)
    glide = 1.0 - (1.0 - 1.0 / 64.0) ** (44100.0 / fs)
    rows = [
        ("MK_IIR_A", IIR_A / scale, "13 Hz one-pole high-pass in"),
        ("MK_IIR_B", IIR_B / scale, "2 Hz one-pole high-pass out"),
        ("MK_A_B0", a0, "biquad A b0 = b2 (19.16 kHz, Q 0.4317)"),
        ("MK_A_B1", a1, "biquad A b1"),
        ("MK_A_NA1", -aa1, "biquad A -a1"),
        ("MK_A_NA2", -aa2, "biquad A -a2"),
        ("MK_B_B0", b0, "biquad B b0 = b2 (19.16 kHz, Q 1.1582)"),
        ("MK_B_B1", b1, "biquad B b1"),
        ("MK_B_NA1", -ba1, "biquad B -a1"),
        ("MK_B_NA2", -ba2, "biquad B -a2"),
        ("MK_GLIDE32", (1.0 - glide) ** 32, "what is left of a knob step after a block: (1 - glide)^32"),
    ]
    out = [f"#elif FX_MACKITY_RATE == {fs}"]
    for name, v, doc in rows:
        out.append(f"#define {name:<9} {lit(v):<17} /* {doc} */")
    return "\n".join(out)


if __name__ == "__main__":
    rates = [int(a) for a in sys.argv[1:]] or [48000, 44100]
    text = "\n".join(block(fs) for fs in rates)
    print(text.replace("#elif", "#if", 1))
    print("#else\n#error \"FX_MACKITY_RATE: run gen_constants.py for this rate\"\n#endif")
