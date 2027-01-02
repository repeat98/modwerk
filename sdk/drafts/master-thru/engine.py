#!/usr/bin/env python3
"""Master Thru's engine: its source text and its initial words (the tables engine.asm reads at X:@TAB@).

  python3 -B engine.py            # print the tables' first words and a few gains
  engine.text(tab, cont)          # engine.asm with its markers filled
  engine.init()                   # the 272 initial words: VOL, the balance table, padding, eight zero coefficients
  engine.coefficients(words)      # what the engine writes for the six control words (the reference model)

Authored module code only; no stock words.
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
ONE = 0x7fffff
# VOL 0 (stored 64) is the master's own scale: the mixdown writes T1-T7 and DIR into the master's record without the
# x4 it gives the main outputs, so an input at a quarter is at the level DIR at unity would give it. To be checked on
# the unit against a THRU machine at VOL 0 with the same input (ENGINE.md).
UNITY = 0.25


def gain_db(v):
    """VOL's curve: -64 (0) silent, -63..0 from -60 dB up to unity, 0..+63 up to +12 dB."""
    if v <= 0:
        return None
    return (v - 64) * (60.0 / 63) if v < 64 else (v - 64) * (12.0 / 63)


def frac(x):
    return max(0, min(ONE, int(round(x * 0x800000))))


def vol_table():
    return [0 if gain_db(v) is None else frac(UNITY * 10 ** (gain_db(v) / 20)) for v in range(128)]


def balance_table():
    """One table for both sides, 129 words: R = T[PAN], L = T[128 - PAN]. 0 (stored 64) is centre with both sides at
    unity; one side falls to silence at each end (and one step in from it). One table keeps the region clear of the
    stream channel's X:$3840 (dsp-sites.json)."""
    return [ONE if i >= 64 else frac(max(0, i - 1) / 63) for i in range(129)]


def pan_tables():
    """AMP BAL's law per side, as the engine reads it from balance_table."""
    t = balance_table()
    return [t[128 - p] for p in range(128)], [t[p] for p in range(128)]


def init():
    return vol_table() + balance_table() + [0] * 7 + [0] * 8


def text(tab, cont):
    if tab % 0x80:
        raise ValueError('The tables must start on a multiple of $80 (the coefficients are read modulo 8)')
    marks = {'@TAB@': tab, '@PANL@': tab + 0x100, '@PANR@': tab + 0x80, '@COEF@': tab + 0x108, '@COEF4@': tab + 0x10c, '@LAST@': tab + 0x101, '@CONT@': cont}
    out = (HERE / 'engine.asm').read_text()
    for mark, value in marks.items():
        out = out.replace(mark, '$%x' % value)
    return out


def _value(word):
    return max(0, min(127, ((word + 0x8000) & 0xffffff) >> 16 if word < 0x800000 else -1))


def _mul(a, b):
    return (a * b) >> 23


def coefficients(words):
    """The eight coefficients for six control words (each value << 16, maybe with a fraction), as engine.asm makes
    them: per pair the first input's L, R, the second input's L, R."""
    vol, (left, right) = vol_table(), pan_tables()
    out = []
    for mode, v, p in (words[0:3], words[3:6]):
        mode, v, p = _value(mode), _value(v), _value(p)
        gl, gr = _mul(left[p], vol[v]), _mul(right[p], vol[v])
        out += {1: [gl, 0, 0, gr], 2: [gl, gr, 0, 0], 3: [0, 0, gl, gr], 4: [gl, gr, gl, gr]}.get(mode, [0, 0, 0, 0])
    return out[4:] + out[:4]  # the top row drives the block's words 2-3 (input A), the bottom words 0-1 (input C)


if __name__ == '__main__':
    words = init()
    print('%d initial words' % len(words))
    for v in (0, 1, 32, 64, 96, 127):
        print('VOL %+4d: $%06x' % (v - 64, vol_table()[v]))
    print('stereo A B at 0/0:', ['$%06x' % k for k in coefficients([1 << 16, 64 << 16, 64 << 16, 0, 0, 0])])
