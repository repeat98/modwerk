#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""A temporary fx_midiverb_tables.h from the private Midiverb bank.

Every program's words as the module streams them (header, input offset, units, LFO block; the checksum left out:
nothing is streamed here), with each unit's handler word decoded once, here: verify.py's run() takes the kind as
HANDLERS[h // SLOT] and the reads as READS - (h % SLOT) // 2; the table holds kind * 8 + reads instead, so the sound
chip never divides. Only handler words change; the offsets, and the LFO block the update reads and writes, are the
module's words unchanged.

The 225 programs occupy 51,974 bytes as words. The USB slot stores a pool of words and, per program, a list of
tokens (pool position, length) whose slices, joined, are the program's input offset and units. A program's slices may
be any earlier run of the pool (greedy, runs of at least MIN_RUN words), so programs that share runs of words share
their storage. A program is unpacked into the instance's state when it is picked (fx_midiverb.c mv_load). The LFO
blocks of Midiverb II's chorus and flange programs are read only and stay here, one copy of each.

usage: gen_tables.py OUT [--check]   OUT should be in a private temporary directory."""
import collections
import pathlib
import sys

from mvot import PROGRAMS, RING, value_map

MIN_RUN = 4
# Format constants checked against the reference by mv48.py. Generating data
# for a USB package only reads the two pinned data files, and runs no other module.
KINDS = ["run", "st", "stc", "stn", "stnc", "outR", "outRc", "outL", "outLc", "end", "tick", "sh"]
SLOT, READS = 24, 7


def split(w):
    """The index after the program's END unit (where an LFO block starts): its units are w[2:split]."""
    i = 2
    while True:
        h = w[i]
        kind, k = KINDS[h >> 3], h & 7
        i += 1
        if kind == "end":
            return i
        i += 1 if kind == "tick" else k + (0 if kind == "run" else 1)


def decoded(words):
    """The program's words without its checksum, each handler word as kind * 8 + reads (the walk is run()'s)."""
    n = words[0] & 0x7FFF
    w = list(words[:n])
    i = 2
    while True:
        h = w[i]
        kind = KINDS[h // SLOT]
        k = 0 if kind in ("end", "tick") else READS - (h % SLOT) // 2
        assert 0 <= k <= 7
        w[i] = KINDS.index(kind) * 8 + k
        i += 1
        if kind == "end":
            break
        if kind == "tick":
            i += 1
            continue
        i += k + (0 if kind == "run" else 1)
    return w


def pack(programs):
    pool, index, tokens, starts = [], collections.defaultdict(list), [], []
    for w in programs:
        starts.append(len(tokens))
        i = 0
        while i < len(w):
            best_len, best_at = 0, 0
            if i + 1 < len(w):
                for s in index.get((w[i], w[i + 1]), ()):
                    n = 0
                    while i + n < len(w) and s + n < len(pool) and pool[s + n] == w[i + n] and n < 255:
                        n += 1
                    if n > best_len:
                        best_len, best_at = n, s
            if best_len >= MIN_RUN:
                tokens.append((best_at, best_len))
                i += best_len
                continue
            at = len(pool)
            pool.append(w[i])
            if len(pool) >= 2:
                index[(pool[-2], pool[-1])].append(len(pool) - 2)
            if len(tokens) > starts[-1] and sum(tokens[-1]) == at and tokens[-1][1] < 255:
                tokens[-1] = (tokens[-1][0], tokens[-1][1] + 1)
            else:
                tokens.append((at, 1))
            i += 1
    starts.append(len(tokens))
    return pool, tokens, starts


def unpack(pool, tokens, starts, g):
    out = []
    for at, n in tokens[starts[g]:starts[g + 1]]:
        out += pool[at:at + n]
    return out


def rows(values, per=16, fmt="%d"):
    return "\n".join("    " + ", ".join(fmt % v for v in values[i:i + per]) + "," for i in range(0, len(values), per))


def slots(w, s):
    """Program w's units w[2:s] walked as run() walks them: (index, kind, role) of every word after a handler word,
    role "read", "arg" (a store's, an output's or SH's) or "tick"."""
    out, i = [], 2
    while i < s:
        kind, k = KINDS[w[i] >> 3], w[i] & 7
        i += 1
        if kind == "end":
            break
        if kind == "tick":
            out.append((i, kind, "tick"))
            i += 1
            continue
        out += [(i + j, kind, "read") for j in range(k)]
        i += k
        if kind != "run":
            out.append((i, kind, "arg"))
            i += 1
    return out


def compiled(w):
    """fx_midiverb.c mv_compile for program w, its sizes: (elements, offsets outside the SH pairs, inside the first,
    inside the second, the most reads waiting for a store). The stream is elements of two reads and a store, in the
    program's order: a store unit's reads are those since the store before (RUN's, SH's and a plain OUT's join it;
    an OUTc's or END's are dropped); past two, each two more go first in an element that writes its first read's word
    back as it was; fewer than two are made up with reads of the word the store before wrote (or of the input). The
    stream ends with OUT L's and OUT R's offsets."""
    s = split(w)
    static, inside, elements, cls, nsh, outs, most = 0, [0, 0], 0, 0, 0, set(), 0

    def slot(c):
        nonlocal static
        if c:
            inside[c - 1] += 1
        else:
            static += 1

    pend = []
    last_cls = 0  # the store before's class (the input's: 0)
    for i, kind, role in slots(w, s):
        if role == "tick":
            continue
        if role == "read":
            pend.append(cls)
            most = max(most, len(pend))
            continue
        if kind == "sh":
            nsh += 1
            cls = (nsh + 1) // 2 if nsh % 2 else 0
            continue
        if kind in ("st", "stc", "stn", "stnc"):
            while len(pend) > 2:
                slot(pend[0]), slot(pend[1]), slot(pend[0])
                elements += 1
                pend = pend[2:]
            pend += [last_cls] * (2 - len(pend))
            slot(pend[0]), slot(pend[1]), slot(cls)
            elements += 1
            last_cls, pend = cls, []
        else:  # an output: after the stores (no store follows it to its word: tests/host_test.py runs every program)
            assert kind[:4] not in outs and cls == 0, (kind, cls)
            outs.add(kind[:4])
            slot(cls)
            if kind.endswith("c"):
                pend = []
    assert outs == {"outL", "outR"}
    return elements, static, inside[0], inside[1], most


def checked(w):
    """The program's units and LFO block, with what fx_midiverb.c relies on asserted: every ring offset below RING; an
    LFO program's tick its first unit and its block right after END, 83 words, 2 LFOs; each LFO writing the args of
    two SH units (in, then ww: the ring's base comes back after each pair, so the units outside the pairs run at the
    sample's base) and two reads of the second one, between them; no other word changes."""
    s = split(w)
    units, block = w[2:s], w[s:]
    sl = slots(w, s)
    for i, kind, role in sl:
        if role == "read" or (role == "arg" and kind != "sh"):
            assert 0 <= w[i] < RING, (i, kind, w[i])
    shs = [i for i, kind, role in sl if kind == "sh" and role == "arg"]
    if not block:
        assert not shs and all(kind != "tick" for _, kind, _ in sl)
        return units, block
    assert KINDS[w[2] >> 3] == "tick" and w[3] + 1 == s and len(block) == 83 and block[82] == 3, len(block)
    assert sum(kind == "tick" for _, kind, _ in sl) == 1
    lfos, at = [], 0
    while block[at] != 3:
        lfos.append(tuple(block[at + j] + 1 for j in (5, 6, 7, 8)))  # words[] indices
        for r in range(16):
            assert 0 <= block[at + 9 + 2 * r] < RING and 0 <= block[at + 10 + 2 * r] < RING
        at += 41
    assert len(lfos) == 2 and at == 82
    reads_of = {i: kind for i, kind, role in sl if role == "read"}
    assert [x for l in lfos for x in l[:2]] == shs, (lfos, shs)
    for l in lfos:
        assert reads_of.get(l[2]) == "sh" and reads_of.get(l[3]) == "sh" and l[0] < l[2] < l[1] and l[0] < l[3] < l[1], l
    return units, block


def generate(out, check=False):
    if not __debug__:
        raise RuntimeError("Run without -O so program validation remains enabled")
    assert RING == 15608 and len(PROGRAMS) == 225
    programs = [decoded(p["words"]) for p in PROGRAMS]
    parts = [checked(w) for w in programs]
    streams = [[w[1]] + units for w, (units, _) in zip(programs, parts)]
    blocks, lfo_of = [], []
    for _, block in parts:
        if not block:
            lfo_of.append(255)
            continue
        if block not in blocks:
            blocks.append(block)
        lfo_of.append(blocks.index(block))
    pool, tokens, starts = pack(streams)
    for g, w in enumerate(streams):
        assert unpack(pool, tokens, starts, g) == w, g
    assert len(pool) < 65536 and all(n < 256 for _, n in tokens) and len(blocks) < 255
    count, vmap = value_map()
    units = max(len(u) for u, _ in parts)
    sizes = [compiled(w) for w in programs]
    elements, static, inside, waiting = (max(z[0] for z in sizes), max(z[1] for z in sizes),
                                         max(max(z[2], z[3]) for z in sizes), max(z[4] for z in sizes))
    raw = sum(len(p["words"]) for p in PROGRAMS) * 2
    packed = 2 * len(pool) + 3 * len(tokens) + 2 * len(starts) + 2 * 83 * len(blocks) + len(lfo_of)
    text = f"""/* Generated by tests/gen_tables.py. Private build input only. Do not commit.
 * The 225 Alesis Midiverb, Midiverb II and Midifex programs by Keith Barr and Alesis
 * are excluded from the engine's MIT licence. See LICENSE.
 *
 * The programs packed ({raw:,} bytes as the module's words, {packed:,} here):
 * mv_pool, mv_tok_at, mv_tok_len, mv_first: program g's stream is the pool's slices mv_tok_at[t] .. + mv_tok_len[t]
 * for t from mv_first[g] to mv_first[g + 1], joined: the input's ring offset (the module's word 1), then its units up
 * to END (words 2 on), each handler word as kind * 8 + reads, kinds in verify.py HANDLERS order.
 * mv_lfo_of[g], mv_lfo: a Midiverb II chorus or flange program's LFO block (the module's words after END, read only:
 * the update writes into the units), or MV_NO_LFO.
 * mv_value: PROG's value (its zone, 0..MV_VALUES-1) to the program, for MV1, MV2 and FEX: the module's own map, so a
 * value picks the program it picks on the Octatrack (0.1.0's values keep their programs; past a bank's last program
 * the value holds it). */
#ifndef FX_MIDIVERB_TABLES_H
#define FX_MIDIVERB_TABLES_H

#include <stdint.h>

#define MV_PROGRAMS {len(programs)}
#define MV_VALUES {count}
#define MV_RING {RING}          /* the ring the programs were laid into (words); the module's verify.py RING */
#define MV_UNITS_MAX {units}       /* the most words of units, from the first unit to END */
#define MV_ELEMENTS_MAX {elements}   /* the longest compiled program (fx_midiverb.c mv_compile; tests/gen_tables.py compiled) */
#define MV_WAITING_MAX {waiting}    /* the most reads before a store */
#define MV_STATIC_MAX {static}     /* the most ring offsets in a program outside the LFOs' SH pairs */
#define MV_INSIDE_MAX {inside}      /* the most ring offsets in a program inside one SH pair */
#define MV_LFO_WORDS 83        /* an LFO block: 2 LFOs of 41 words and a 3 */
#define MV_LFO_BLOCKS {len(blocks)}
#define MV_NO_LFO 255
#define MV_POOL {len(pool)}
#define MV_TOKENS {len(tokens)}

static const uint16_t mv_pool[MV_POOL] = {{
{rows(pool)}
}};

static const uint16_t mv_tok_at[MV_TOKENS] = {{
{rows([a for a, _ in tokens])}
}};

static const uint8_t mv_tok_len[MV_TOKENS] = {{
{rows([n for _, n in tokens], 24)}
}};

static const uint16_t mv_first[MV_PROGRAMS + 1] = {{
{rows(starts)}
}};

static const uint8_t mv_lfo_of[MV_PROGRAMS] = {{
{rows(lfo_of, 24)}
}};

static const uint16_t mv_lfo[MV_LFO_BLOCKS][MV_LFO_WORDS] = {{
""" + "\n".join("  {\n" + rows(b, 16) + "\n  }," for b in blocks) + """
};

static const uint8_t mv_value[3][MV_VALUES] = {
""" + "\n".join("  {\n" + rows(r, 20) + "\n  }," for r in vmap) + """
};

#endif
"""
    if check:
        stale = not out.is_file() or out.read_text() != text
        print(f"{out.name}: {'STALE' if stale else 'up to date'}")
        sys.exit(1 if stale else 0)
    out.write_text(text)
    print(f"{out}: {len(programs)} programs, {raw:,} bytes as words, {packed:,} packed "
          f"(pool {len(pool)} words, {len(tokens)} tokens, {len(blocks)} LFO blocks); units up to {units} words, {elements} elements, {static} + 2 x {inside} offsets, {waiting} reads waiting; "
          f"MV_VALUES {count}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) != 1:
        sys.exit("usage: gen_tables.py OUT [--check]")
    generate(pathlib.Path(args[0]), "--check" in sys.argv)
