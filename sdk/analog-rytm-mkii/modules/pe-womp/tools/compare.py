#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare the fixed-point renders (tools/run_host_test.sh DIR) with the model's (tools/proto.py DIR), hit by hit.

    python3 tools/compare.py PROTO_DIR FIXED_DIR

For each file both have: per hit, the spectrum's cosine similarity over the hit's first 0.3 s, the strongest
partial, and the times to -20 and -40 dB. Files are normalised to the same peak by both writers, so levels compare.
"""
import os
import sys
import wave

import numpy as np

FS = 48000
GAPS = {'t01': 1.0, 't02': 1.6, 't03': 1.2, 't04': 2.0, 't05': 0.8, 't06': 1.6, 't07': 1.0, 't08': 0.8}


def read(path):
    with wave.open(path) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16) / 32768.0


def fall(x, db):
    env = np.maximum.accumulate(np.abs(x)[::-1])[::-1]
    peak = env[0] + 1e-12
    below = np.nonzero(env < peak * 10 ** (db / 20))[0]
    return below[0] / FS if len(below) else len(x) / FS


def main():
    pd, fd = sys.argv[1], sys.argv[2]
    worst = 1.0
    for name in sorted(os.listdir(fd)):
        key = name[:3]
        if key not in GAPS or not os.path.exists(os.path.join(pd, name)):
            continue
        a, b = read(os.path.join(pd, name)), read(os.path.join(fd, name))
        gap = int(GAPS[key] * FS)
        rows = []
        for h in range(len(a) // gap):
            x, y = a[h * gap:(h + 1) * gap], b[h * gap:(h + 1) * gap]
            n = min(len(x), len(y), int(0.3 * FS))
            X, Y = np.abs(np.fft.rfft(x[:n] * np.hanning(n))), np.abs(np.fft.rfft(y[:n] * np.hanning(n)))
            cos = float(X @ Y / (np.linalg.norm(X) * np.linalg.norm(Y) + 1e-12))
            worst = min(worst, cos)
            fa, fb = np.argmax(X) * FS / n, np.argmax(Y) * FS / n
            rows.append(f'cos {cos:.3f} f {fa:6.0f}/{fb:6.0f} -20dB {fall(x, -20):.2f}/{fall(y, -20):.2f}'
                        f' -40dB {fall(x, -40):.2f}/{fall(y, -40):.2f} peak {np.max(np.abs(x)):.2f}/{np.max(np.abs(y)):.2f}')
        print(name)
        for r in rows:
            print('   ', r)
    print(f'worst spectrum cosine {worst:.3f}')


if __name__ == '__main__':
    main()
