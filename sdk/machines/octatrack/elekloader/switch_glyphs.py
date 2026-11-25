#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The stepped switch's glyphs (fxpage.s mw_wide_switch): 33 places on stock's 270-degree switch arc, 7:30 to
4:30. Stock's format, as Sidechain Compressor's ui_switch.s lends them: a record {17, 11, 1, pixels, mask} and 17
columns of pixels, one long each, bit 31 the bottom row. The knob's outline is the pixels stock's switch glyphs
share; the pointer is a line from the centre to radius 4.

    python3 -B switch_glyphs.py --write   # rewrite the block in fxpage.s
    python3 -B switch_glyphs.py --check   # exit 1 if it differs
"""
import math
import pathlib
import re
import sys

PLACES = 33
FXPAGE = pathlib.Path(__file__).resolve().parent / "fxpage.s"
# The outline every stock switch glyph shares (columns 3..13 of the 17).
OUTLINE = [0, 0, 0, 0x0E000000, 0x31800000, 0x40400000, 0x40400000, 0x80200000, 0x80200000, 0x80200000,
           0x40400000, 0x40400000, 0x31800000, 0x0E000000, 0, 0, 0]


def glyph(place):
    cols = list(OUTLINE)
    a = math.radians(-135 + 270 * place / (PLACES - 1))  # clockwise from 12:00
    x0, y0, x1, y1 = 8, 5, 8 + round(4 * math.sin(a)), 5 + round(4 * math.cos(a))
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    err = dx + dy
    while True:
        cols[x0] |= 1 << (31 - y0)
        if (x0, y0) == (x1, y1):
            return cols
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy


def block():
    lines = ["| switch glyphs begin (switch_glyphs.py --write)", "        .balign 4", "mw_switch_glyphs:"]
    lines += [f"        .long   17, 11, 1, mw_switch_px{p}, MW_SW_MASK" for p in range(PLACES)]
    for p in range(PLACES):
        cols = glyph(p)
        lines.append(f"mw_switch_px{p}:")
        for i in range(0, 17, 6):
            lines.append("        .long   " + ", ".join(f"0x{c:08x}" for c in cols[i:i + 6]))
    lines.append("| switch glyphs end")
    return "\n".join(lines)


def main():
    text = FXPAGE.read_text()
    pattern = re.compile(r"\| switch glyphs begin.*?\| switch glyphs end", re.S)
    new = pattern.sub(lambda _: block(), text)
    if "--check" in sys.argv:
        sys.exit(0 if new == text else "fxpage.s's switch glyphs are stale: run switch_glyphs.py --write")
    FXPAGE.write_text(new)


if __name__ == "__main__":
    main()
