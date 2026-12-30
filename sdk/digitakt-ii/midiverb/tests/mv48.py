# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""The Digitakt II port's definition, in Python: what fx_midiverb.c must output, bit for bit.

Everything that makes the sound is the Octatrack module's own verify.py, imported unchanged (mvot.V): run() (one
program sample over the module's words and ring), half(), mixed(), clamp(), lfo_update(). This file adds only what
differs on the Digitakt II, and keeps verify.py model()'s order of decisions call for call:

- The program comes from PROG and BANK through the module's value map (stream.h mv_value), and is there at once: no
  stream, no chunks, no checksum (the table is in the sound chip's memory). A new program, as on the Octatrack, waits
  for the playing one to fade (16 calls, the wet's mix falling by MIX/256 a sample), then the ring clears and the
  reverb stays silent for 31 calls before it plays.
- A call is the Digitakt II's block, 32 samples (the Octatrack's is 16); the half rate is the same: a program sample
  every second sample (24 kHz at 48 kHz).
- The audio is the bus's floats; the engine sees each sample as the 24-bit word the Octatrack's DSP would hold
  (trunc(x * 2^23), clamped to 24 bits). See fx_midiverb.c for the dry path.
- LEVL and MIX are the Octatrack's words: value << 16, an LFO's fraction in bits 8-15 (the engine multiplies by the
  whole word, so a fraction counts there as here). MIX 127 exactly is 0x7fffff, as in the engine.
- STOP's tail kill, where a base supplies one, is the same as the Octatrack's (verify.py model(), chunk 0xff).

Inputs and outputs here are those 24-bit integers; fx_midiverb.c's float output is (K + q) / 2^23 for an input
sample K / 2^23 (tests/host_test.py, tests/sim_vectors.c)."""
from gen_tables import KINDS, SLOT, READS
from mvot import PROGRAMS, RING, load_verify, value_map

V = load_verify()
assert (V.HANDLERS, V.SLOT, V.READS) == (KINDS, SLOT, READS)

N = 32
NONE = None
VALUES, VMAP = value_map()


def knob(word):
    """A row word as (value 0..127, fraction 0..255): out of range clamps and drops the fraction."""
    v = word >> 8
    if v < 0:
        return 0, 0
    if v > 127:
        return 127, 0
    return v, word & 0xFF


def ot_word(word):
    v, f = knob(word)
    return (v << 16) | (f << 8)


def zone(word, count):
    v, _ = knob(word)
    return min(count - 1, v * count >> 7)


def pick(params):
    """PROG (slot 0) and BANK (slot 3) to the program's index in programs.json."""
    return VMAP[zone(params[3], 3)][zone(params[0], VALUES)]


def param_for(g):
    """(PROG word, BANK word) that pick the program g: the first value of its bank that maps to it."""
    for bank in range(3):
        for value in range(VALUES):
            if VMAP[bank][value] == g:
                low = lambda z, n: ((z * 128 + n - 1) // n) << 8  # noqa: E731  (the zone's lowest value)
                return low(value, VALUES), low(bank, 3)
    raise KeyError(g)


class Midiverb48:
    """One instance (a track or a send). block(left, right, params, kill) -> (left, right), 32 samples each."""

    def __init__(self):
        self.s = dict(playing=NONE, loading=NONE, loaded=False, counter=0, fade=0, kill=False)
        self.lfo = dict(count=0, state=[0, 0, 0, 0])
        self.area = None
        self.ring = [0] * RING
        self.p = self.phase = self.held = 0
        self.wet_mix = self.step = 0
        self.y_prev, self.y_cur, self.out_run = [0, 0], [0, 0], [0, 0]
        self.offsets = [RING, -1]  # the range of ring offsets run() was handed (a sanity record for the tests)

    def _restart(self):
        self.p = self.phase = 0
        self.y_prev, self.y_cur = [0, 0], [0, 0]
        self.ring = [0] * RING

    def block(self, left, right, params, kill=False):
        s = self.s
        g = pick(params)
        lev, mix = ot_word(params[1]), ot_word(params[5])
        mix = 0x7FFFFF if mix == 0x7F0000 else mix
        if kill:                                          # verify.py model(): chunk 0xff
            if not s["kill"]:
                s.update(kill=True, fade=0, counter=31)
                self._restart()
        elif s["fade"]:
            s["kill"] = False
            s["fade"] -= 1
            if not s["fade"]:
                s["playing"] = NONE
        elif s["playing"] != g:
            if s["loading"] != g and s["playing"] is not NONE:
                s["fade"], self.step = 16, mix >> 8
                self.wet_mix = mix
            elif s["loading"] != g:                       # the whole program at once: loaded, the checksum moot
                s.update(loading=g, loaded=True, playing=NONE, counter=31)
                self.lfo = dict(count=0, state=[0, 0, 0, 0])
                self.area = list(PROGRAMS[g]["words"])
                self._restart()
        if not kill:
            s["kill"] = False
        if s["counter"]:
            s["counter"] -= 1
            quiet = True
        else:
            if s["loaded"]:
                s.update(playing=s["loading"], loading=NONE, loaded=False)
            quiet = s["kill"] or s["playing"] is NONE
        if quiet:
            return [V.mixed(v, 0, mix, 0) for v in left], [V.mixed(v, 0, mix, 0) for v in right]
        if not s["fade"]:
            self.wet_mix = mix
        out_l, out_r = list(left), list(right)
        for n in range(len(left)):
            dl, dr = left[n], right[n]
            if self.phase == 0:
                self.held, self.phase = (dl + dr) >> 1, 1
                wet = [(self.y_prev[0] + self.y_cur[0]) >> 1, (self.y_prev[1] + self.y_cur[1]) >> 1]
            else:
                x0 = (dl + dr + 2 * self.held) >> 2
                x1 = V.clamp((x0 * lev) >> 21)
                self.p = V.run(self.area, self.ring, self.p, V.half((x1 >> 3) & ~0x1FF), self.out_run, self.lfo)
                self.y_prev, self.y_cur = self.y_cur, list(self.out_run)
                wet, self.phase = list(self.y_prev), 0
            if s["fade"]:
                self.wet_mix = max(0, self.wet_mix - self.step)
            out_l[n] = V.mixed(dl, wet[0], mix, self.wet_mix)
            out_r[n] = V.mixed(dr, wet[1], mix, self.wet_mix)
        return out_l, out_r


class Lcg:
    """The test signal both sides make (tests/sim_vectors.c lcg): 24-bit words."""

    def __init__(self, seed):
        self.x = seed & 0xFFFFFFFF

    def next(self):
        self.x = (self.x * 1664525 + 1013904223) & 0xFFFFFFFF
        return self.x


def fnv(h, word):
    """FNV-1a over a 32-bit word's four bytes, low first (sim_vectors.c fnv)."""
    for b in range(4):
        h = ((h ^ ((word >> (8 * b)) & 0xFF)) * 0x01000193) & 0xFFFFFFFF
    return h


def fbits(k):
    """The float32 bits of k / 2^23 (k a 24-bit integer: exact)."""
    import struct
    return struct.unpack("<I", struct.pack("<f", k / 8388608.0))[0]
