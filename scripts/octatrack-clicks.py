#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Clicks and dropouts in a recording of the Octatrack's MAIN (the `rec` tool's WAV: MAIN L/R, CUE L/R).

  scripts/octatrack-clicks.py TAKE.wav [--channels 0,1] [--grid 0.5] [--expect SECONDS]

A click is a jump in the signal's second difference far above its typical size (a sustained sound has a small,
steady one); a dropout is 5 ms near silence between louder stretches. With --grid, clicks within 3 ms of a
period's beat (the first click's phase) are the pattern's own onsets (trigs restarting a sample), and only the
others count. Prints each with its time and a summary
line; a sustained, looped sample shows clicks that a drum would hide. A take under a second, one whose length is off
--expect by more than 1 % (at least 0.1 s), one of only zeros, or a checked channel with no sound (a track that plays no
sample: a trig on it makes no sound) fails before anything is counted: no clicks in it proves nothing."""
import argparse, struct, sys
import numpy as np


def read(path):
    data = open(path, 'rb').read()
    if data[:4] != b'RIFF' or data[8:12] != b'WAVE': raise SystemExit(path + ': not a WAV file')
    at, fmt, frames = 12, None, None
    while at + 8 <= len(data):
        kind, size = data[at:at + 4], struct.unpack('<I', data[at + 4:at + 8])[0]
        body = data[at + 8:at + 8 + size]
        if kind == b'fmt ': fmt = struct.unpack('<HHIIHH', body[:16])
        if kind == b'data': frames = body
        at += 8 + size + (size & 1)
    tag, channels, rate, _, _, bits = fmt
    if tag == 0xfffe: tag = struct.unpack('<H', data[data.index(b'fmt ') + 8 + 24:][:2])[0]  # WAVE_FORMAT_EXTENSIBLE
    kind = {(1, 16): '<i2', (1, 24): None, (1, 32): '<i4', (3, 32): '<f4'}[(tag, bits)]
    if kind is None:
        raw = np.frombuffer(frames, dtype=np.uint8).reshape(-1, 3)
        x = (raw[:, 0].astype(np.int32) | raw[:, 1].astype(np.int32) << 8 | raw[:, 2].astype(np.int32) << 16) << 8 >> 8
        x = x / 8388608.0
    else:
        x = np.frombuffer(frames, dtype=kind).astype(np.float64)
        if tag == 1: x /= float(2 ** (bits - 1))
    return x.reshape(-1, channels), rate


def incomplete(x, rate, expect=None):
    """Why the take cannot be judged, or None: too short, not the length asked for, or all zeros."""
    length = len(x) / rate
    if length < 1 or (expect and abs(length - expect) > max(0.01 * expect, 0.1)):
        return 'incomplete USB capture: %.2f s%s' % (length, ' of the %.2f s asked for' % expect if expect else '')
    if not np.any(x):
        return ('the take is all zeros: on macOS the terminal needs microphone access (System Settings, Privacy & Security, '
                'Microphone); without it a USB input still enumerates but delivers zeros')
    return None


SILENT = 1e-4  # a channel's peak under -80 dBFS: nothing played into it


def silent(x, channels):
    """Why the checked channels cannot be judged, or None: one holds no sound, so it shows no click and no dropout."""
    quiet = [ch for ch in channels if np.max(np.abs(x[:, ch])) < SILENT]
    if not quiet: return None
    return ('channel %s holds no sound: the track recorded there plays no sample (a trig on a track without one makes no '
            'sound). Record a track that plays a sample' % ','.join(map(str, quiet)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('take')
    ap.add_argument('--channels', default='0,1')
    ap.add_argument('--grid', type=float, default=0.0, help='seconds between the pattern\'s own onsets')
    ap.add_argument('--expect', type=float, help='seconds the take was recorded for')
    args = ap.parse_args()
    x, rate = read(args.take)
    channels = list(map(int, args.channels.split(',')))
    why = incomplete(x, rate, args.expect) or silent(x, channels)
    if why: raise SystemExit('%s: %s' % (args.take, why))
    total = 0
    for ch in channels:
        s = x[:, ch]
        rms = float(np.sqrt(np.mean(s ** 2))) or 1e-12
        d2 = np.abs(s[2:] - 2 * s[1:-1] + s[:-2])
        typical = float(np.median(d2)) or 1e-12
        hits = np.flatnonzero(d2 > max(25 * typical, 0.02 * rms * 4))
        clicks, last = [], -rate
        for h in hits:
            if h - last > rate // 100: clicks.append(h)  # one per 10 ms
            last = h
        win = rate // 200  # 5 ms
        n = len(s) // win
        level = np.sqrt(np.mean(s[:n * win].reshape(n, win) ** 2, axis=1))
        drops = [i for i in range(1, n - 1) if level[i] < 0.01 * rms and level[i - 1] > 0.2 * rms and level[i + 1] > 0.2 * rms]
        if args.grid and clicks:
            period, phase, slack = args.grid * rate, clicks[0], 0.003 * rate
            onsets = [c for c in clicks if min((c - phase) % period, period - (c - phase) % period) <= slack]
            clicks = [c for c in clicks if c not in onsets]
            print('channel %d: %d onsets on the %.3f s grid' % (ch, len(onsets), args.grid))
        print('channel %d: rms %.4f, %d clicks, %d dropouts' % (ch, rms, len(clicks), len(drops)))
        for c in clicks[:20]: print('  click at %.3f s (x%.0f the typical step)' % (c / rate, d2[c] / typical))
        for d in drops[:20]: print('  dropout at %.3f s' % (d * win / rate))
        total += len(clicks) + len(drops)
    print('%s: %.1f s, %d events' % (args.take, len(x) / rate, total))


if __name__ == '__main__':
    main()
