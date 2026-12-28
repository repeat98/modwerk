# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""tests/sim_vectors.c's cases computed by the model (mv48.py over the module's verify.py): the lines the C must print.
Each function returns the line's (what, g, hash)."""
import struct

from gen_tables import decoded
from mv48 import N, Lcg, Midiverb48, fbits, fnv, param_for
from mvot import PROGRAMS

KILL_SLOT = 14


def s32(x):
    return x - (1 << 32) if x & 0x80000000 else x


def fill(sl, sr, block):
    """sim_vectors.c fill(): 24-bit words."""
    left, right = [], []
    for n in range(N):
        i = block * N + n
        on = (i % 4800) < 2400
        lv, rv = s32(sl.next()) >> 9, s32(sr.next()) >> 10
        left.append(lv if on else 0)
        right.append(rv if on else 0)
    return left, right


def hash_block(h, left, right):
    for v in left + right:
        h = fnv(h, fbits(v))
    return h


def case_prog(g, blocks, moving=False):
    sl, sr, kn = Lcg(1 + g), Lcg(7777 + g), Lcg(99 + g)
    row = [0] * 16
    row[0], row[3] = param_for(g)
    row[1] = row[5] = 127 << 8
    m, h = Midiverb48(), 0x811C9DC5
    for b in range(blocks):
        left, right = fill(sl, sr, b)
        if moving:
            k = kn.next()
            row[1] = 16 * 256 + (k >> 8) % (112 * 256)
            row[5] = 0 if (b & 63) == 5 else (((k >> 3) & 127) << 8) if (b & 7) == 0 else (k >> 17) % (128 * 256)
        ol, orr = m.block(left, right, row)
        h = hash_block(h, ol, orr)
    return ("move" if moving else "prog"), g, h


def case_switch(count, kills=True):
    sl, sr, x = Lcg(5), Lcg(6), Lcg(12345)
    row = [0] * 16
    row[1], row[5] = 64 << 8, 90 << 8
    row[0], row[3] = param_for(0)
    m, h, b = Midiverb48(), 0x811C9DC5, 0
    for sw in range(count):
        r = x.next()
        row[0], row[3] = param_for((r >> 8) % len(PROGRAMS))
        row[5] = 127 << 8 if (r & 3) == 0 else ((r >> 4) & 0x7FFF) if (r & 3) == 1 else 90 << 8
        for c in range(60):
            kill = kills and ((r >> 16) & 7) == 0 and 50 <= c < 56
            left, right = fill(sl, sr, b)
            ol, orr = m.block(left, right, row, kill)
            h = hash_block(h, ol, orr)
            b += 1
    return "switch", count, h


def case_table(g):
    h = 0x811C9DC5
    for w in decoded(PROGRAMS[g]["words"])[1:]:  # the input offset, the units, the LFO block
        h = fnv(h, w)
    return "table", g, h


__all__ = ["case_prog", "case_switch", "case_table", "KILL_SLOT", "struct"]
