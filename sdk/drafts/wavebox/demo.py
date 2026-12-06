# SPDX-License-Identifier: MIT
"""Listening files from the reference model, for hearing the tables before the voice runs on a unit.

python3 demo.py OUTDIR [SAMPLE.wav]: one file a table (a short phrase in GRIT, then in SMTH, scanning by itself), one
of the MODEs and directions, and with a WAV given, its grabbed USER table. A plain decay stands in for the track's AMP;
the Octatrack's filter and effects are not here.
"""
import math
import struct
import sys
import wave

from reference import Voice, all_tables, grab, DEFAULTS, NAMES, USER, GRIT, SMTH, LOFI, FWD, PING, RAND

NOTES = (0, 3, 7, 10, 12, 7, 3, -2)      # semitones from C3, a minor phrase
STEP = 11025                             # an eighth at 120 BPM


def phrase(tables, base, seconds_note=STEP, notes=NOTES):
    v = Voice(tables)
    out = []
    for st in notes:
        k = list(base)
        hw = (64 << 8) + st * 1280
        k[0] = hw >> 8
        v.trig(k)
        s = v.render(k, seconds_note, ptch_hw=hw)
        env = [math.exp(-3.0 * i / seconds_note) * min(1.0, i / 64) for i in range(seconds_note)]
        out += [x * e for x, e in zip(s, env)]
    return out


def write(path, samples):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(44100)
        w.writeframes(b"".join(struct.pack("<h", max(-32768, min(32767, int(x) >> 8))) for x in samples))


def read_wav(path):
    with wave.open(path, "rb") as w:
        n, ch, width = w.getnframes(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(n)
    if width != 2:
        raise SystemExit("16-bit WAV only")
    vals = struct.unpack("<%dh" % (len(raw) // 2), raw)
    return [sum(vals[i:i + ch]) // ch for i in range(0, len(vals), ch)]


def main():
    out = sys.argv[1]
    user = grab(read_wav(sys.argv[2])) if len(sys.argv) > 2 else None
    tables = all_tables(user)
    for t, name in enumerate(NAMES):
        if t == USER and not user:
            continue
        k = list(DEFAULTS)
        k[1], k[2], k[3], k[4], k[10] = t, 0, 70, 127, PING
        a = phrase(tables, k)
        k[8] = SMTH
        b = phrase(tables, k)
        write(f"{out}/wavebox-{t + 1}-{name.lower()}.wav", a + [0] * 4410 + b)
    # one long note per direction on DIGI, slow, so the scan is heard
    for d, dn in ((FWD, "fwd"), (PING, "ping"), (RAND, "rand")):
        k = list(DEFAULTS)
        k[1], k[3], k[4], k[10], k[8] = 6, 60, 127, d, GRIT
        write(f"{out}/wavebox-scan-{dn}.wav", phrase(tables, k, 44100 * 2, (0, -5)))
    k = list(DEFAULTS)
    k[1], k[3], k[4], k[8], k[5] = 1, 50, 127, LOFI, 70
    write(f"{out}/wavebox-lofi-sub.wav", phrase(tables, k))


if __name__ == "__main__":
    main()
