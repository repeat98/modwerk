"""Grainbox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). The design is original: a capture ring in the FX2 slot's buffer, a slice
clock at the project tempo, and at each slice a decision (ACT) to play the recent audio as grains with three read
heads: CLOUD (a wash of grains from a spray of recent audio), ORBIT (grains from a window that sweeps slowly back
and forth, for drones) or SPARK (grains set off together as rhythmic onsets on the grid, each a pluck that decays),
each with variations A-D. A grain is a window of SHAP's length with a full fade in and out; every call a new piece
of recent audio becomes the newest window, and each head takes it as it wraps, so every grain comes from somewhere
else. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("TIME", "ACT", "SHAP", "RPT", "MIX", "TAIL", "TYPE", "TONE", "VAR", "WIDE", "BLUR", "FDBK")
TYPE_SLOT, VAR_SLOT = 6, 8
DEFAULTS = (2, 64, 32, 3, 64, 64, 0, 127, 0, 0, 0, 0)
DEAREST = (0, 127, 127, 7, 127, 127, 2, 127, 3, 127, 127, 126)   # FDBK 126: the most feedback still recording (127 freezes)
TYPE_NAMES = ("CLOUD", "ORBIT", "SPARK")
VAR_NAMES = ("A", "B", "C", "D")
TIME_LABELS = ("1/64", "1/32", "1/16", "1/8", "1/4", "1/2")
CLOUD, ORBIT, SPARK = 0, 1, 2

BUFFER = 15870          # the FX2 slot's buffer, ending at +$3DFD
R = 14848               # the ring: the buffer's first 14848 words (29 x 512, so the diffuser's lines below align)
DIFF = ((0, 467), (512, 359))   # BLUR's all-pass lines after the ring: (offset from R, length)
AP = 0x500000           # their coefficient, 0.625
FRESH_MAX = R - 16      # captured samples counted up to this
LMAX = 7400             # a chunk: a slice longer than this plays as 2, 4, 8, 16 or 32 chunks that fit (two and a margin in the ring)
# 2 x samples-per-note x tempo24 for each TIME (samples a beat = 63,504,000 / tempo24): (high word, low word)
TIME_DIVIDENDS = ((0, 0x791fd0), (0, 0xf23fa0), (1, 0xe47f40), (3, 0xc8fe80), (7, 0x91fd00), (15, 0x23fa00))
ONE = 0x200000          # a rate of 1 (Q21)
T0 = (0x080000, 0x100000, 0x400000, 0x600000)        # speeds: 0.25, 0.5, 2, 3 (Q21)
SPARK_A = (0x200000, 0x285146, 0x2ff222, 0x400000)   # SPARK's steps (Q21): A a major arpeggio up
SPARK_B = (0x100000, 0x200000, 0x400000, 0x200000)   # B octaves: down, home, up, home
SPARK_C = (0x200000, 0x300000, 0x400000, 0x600000)   # C fifths stacked: 1, 1.5, 2, 3
# ORBIT's second and third heads for VAR A-C (Q21): a fifth and an octave up; an octave down and up; an octave and a fourth down
ORBITS = (0x300000, 0x400000, 0x100000, 0x400000, 0x100000, 0x180000)
ORBIT_SWEEP = (3, 1, 2, 4)  # ORBIT's sweep, back and forth once in 2^n chunks, for VAR A-D
GRAIN_MIN, GRAIN_RANGE = 441, 5292   # SHAP: a grain of 10 ms at 0 to 130 ms at 127
SLOW = 0x1e0000         # a head under 15/16 speed plays its grain longer than the grain: it needs three grains of ring
QSPEED = 0x0c0000       # a head under 3/8 speed (quarter speed) plays its grain four times as long: five grains of ring
CAP_FAST, CAP_SLOW, CAP_QUARTER = 5920, 3946, 2368   # the grain's most, so the spray keeps an eighth of the ring: (R - MARGIN - R/8) / 2, 3, 5
GLIDE = 16              # SHAP's grain moves toward its value by a call's frames at most, 16 a block: no faster than the
#                         writer runs, so a growing window never reaches it (0.1.0 moved 16 a call: 32 in a block a trig splits)
DEEP = (0x200000, 0x100000, 0x155b81)  # CLOUD D, deep: 1, an octave down, a fifth down (Q21)
DETUNE = 0x011d26       # a grain's detune: up to 15 cents either way (2^(15/1200) - 1, Q23)
FEED = 0x39999a         # FDBK's most: 0.45 of the grains back into the ring (at 127 it freezes the ring instead)
TONE_MIN, TONE_RANGE = 0x040000, 0x7bffff   # TONE's low-pass coefficient: 0.03 + 0.97 t^2 (Q23)
SPRAY = 1856            # CLOUD's spray: RPT eighths of the ring
BASES = (0x12, 0x2d, 0x3e)  # the heads' rates before detune (CLOUD, ORBIT)
PREV, PANS, SIDE0 = (0x7b, 0x7c, 0x7d), (0x7e, 0x7f, 0x80), 0x81   # per grain: the window a head last had, its pan; head 0's side gain
REVERSE = 0xe00000      # -1 (Q21)
ACT_SCALE = 0x5a0000    # ACT 127 plays about 70 % of the slices
THIRD = 0x2aaaab        # 1/3: D = MIX + MIX/3, whole at MIX 96
TAIL_MIN, TAIL_RANGE = 0x1b6, 0x64ea   # the tail's decay a sample: about 3 s to -60 dB at TAIL 127, 50 ms at 0
TAIL_END = 0x2000       # -72 dB: the tail is over
SILENT, SILENT_STOP, SILENT_MAX = 44100, 176400, 0x100000   # the silence watch: no new loop, then nothing
FADE_MIN = 64           # a head's fade is at least 64 samples, or half its window if that is shorter, and never under 5:
FADE_FLOOR = 5          # K = 2^25 / F stays a word; F >= W / 64 keeps min(p, W - p) x K x 2^22 a 56-bit sum
NEAR = 64               # a head whose window the writer comes this close to takes the newest window at once
ZONE = NEAR + 1024      # ... after fading out from here, over 64 blocks
MARGIN = 1152           # the spray stops short of the ring's far end by three grains (read at 3x) and this
HALF, QUARTER = 0x400000, 0x200000
SEED = 0x123456
LFSR_TAPS = 0xe10000


def notes():
    """The constants' formulas, for test_reference.py."""
    return {
        "dividends": [2 * round(63504000 / d) for d in (16, 8, 4, 2, 1, 0.5)],
        "T0": [round(r * (1 << 21)) for r in (0.25, 0.5, 2, 3)],
        "SPARK_A": [round(2 ** (s / 12) * (1 << 21)) for s in (0, 4, 7, 12)],
        "ORBITS": [round(r * (1 << 21)) for r in (1.5, 2, 0.5, 2, 0.5, 0.75)],
    }


# ---- the fixed-point model -------------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    return s24(a >> 24)


def ld(x):
    return s24(x) << 24


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def div(n, d):
    """The 24-step div routine: floor(N / 2D), N the 48-bit dividend (effects.md, Traps)."""
    return n // (2 * d)


def stepped(word, top):
    return min((word & 0x7f0000) >> 16, top)


# Each head's words: window start (Y), position high and low, rate, gain, and the scratch word its faded read goes
# to. Every head wraps at the newest window's length (PW).
HEADS = ((0x0b, 0x0d, 0x0e, 0x0f, 0x6b, 0x55),
         (0x78, 0x60, 0x61, 0x62, 0x64, 0x56),
         (0x7a, 0x65, 0x66, 0x67, 0x69, 0x57))
PHASE, SWEEP = 0x6c, 0x35   # ORBIT's sweep: its phase (Q23) and its step a sample
PS, PW = 0x10, 0x11     # the newest window: start (Y) and W, which every head takes at its next wrap


class Model:
    """One instance of engine.asm on a buffer at `base`. call(frames, p) runs one proc on [(left, right)] with the
    parameter block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000, ring=None):
        self.x = [0] * 0x82
        self.ring = ring if ring is not None else [0] * R
        self.lines = [[0] * n for _o, n in DIFF]   # BLUR's all-pass lines (cleared by init)
        self.taps = [0, 0]
        self.writes = []
        x = self.x
        x[0x00] = x[0x0b] = x[0x78] = x[0x7a] = x[PS] = base
        x[0x01] = 1 if ld(base) - ld(0x4000) >= 0 else 0
        x[0x03] = 1
        x[0x05] = SEED
        x[0x24:0x28] = list(T0)
        x[0x28:0x2c] = list(SPARK_A)
        x[0x36:0x3c] = [s24(v) for v in ORBITS]
        x[0x6f:0x73] = list(SPARK_B)
        x[0x73:0x77] = list(SPARK_C)

    def rand(self):
        x = self.x
        v = x[0x05] & 0xffffff
        carry = v & 1
        v >>= 1
        if carry:
            v ^= LFSR_TAPS
        x[0x05] = s24(v)
        return v & 0x7fffff

    def distance(self, start):
        """How far the writer has to go to reach a window starting at start (Y)."""
        x = self.x
        d = (start - x[0x00]) - x[0x02]
        if d < 0:
            d += R
        return d

    def call(self, frames, p):
        x = self.x
        if x[0x01] == 0:
            return list(frames)
        x[0x22] = stepped(p[0x0], 5)
        a1 = p[0x1] & 0x7fffff
        x[0x1f] = 0x7fffff if a1 >= 0x7f0000 else lim(mpy(a1, ACT_SCALE))   # ACT 127: every slice
        x[0x33] = HALF                                  # a grain fades over all of itself: in to its middle, out to its end
        x[0x21] = stepped(p[0x3], 7) + 1
        t5 = p[0x5] & 0x7fffff
        s = lim(ld(0x7fffff) - ld(t5))
        x[0x32] = lim(mpy(lim(mpy(s, lim(mpy(s, s)))), TAIL_RANGE) + ld(TAIL_MIN))
        m = p[0x4] & 0x7fffff
        x[0x1a] = 0x7fffff if m >= 0x7f0000 else m
        x[0x1d] = stepped(p[0xc], 2)
        x[0x1e] = stepped(p[0xd], 3)
        x[0x51] = (p[0xc] & 0x00ff00) << 8              # TONE, slot 7
        x[0x46] = 1 if (p[0xe] & 0x00ff00) == 0x7f00 else 0   # FDBK at 127: freeze, nothing new recorded
        x[0x4e] = (p[0xd] & 0x00ff00) << 8              # WIDE, slot 9
        x[0x4f] = p[0xe] & 0x7f0000                     # BLUR, slot 10: the diffused share
        x[0x50] = lim(mpy((p[0xe] & 0x00ff00) << 8, FEED))   # FDBK, slot 11: the grains back into the ring
        t = s24(p.get(0x13, 0)) >> 8
        t = s24(t)
        if t < 0x2d0:
            t = 0xb40
        if t > 0x1c20:
            t = 0x1c20
        x[0x23] = t
        h, l = TIME_DIVIDENDS[x[0x22]]
        length = div((h << 24) | l, t)
        chunks = 1
        for _ in range(5):                  # up to 32 chunks: a 1/2 at 30 BPM still fits
            if length > LMAX:
                length >>= 1
                chunks <<= 1
        x[0x08] = length                    # a chunk
        x[0x40] = chunks                    # chunks in a slice of TIME
        if x[0x2c] == 0:
            x[0x1b] = x[0x1a]
            x[0x1c] = 0x7fffff
            x[0x19] = x[0x08]
            x[0x2c] = 1
        if abs(ld(x[0x1a]) - ld(x[0x1b])) < ld(64):
            x[0x1b] = x[0x1a]
        if x[0x18]:
            if x[0x15] < TAIL_END:
                self.quiet()
            elif x[0x03]:                   # the writer kept off every window still sounding by a freeze
                near = self.distance(x[PS]) <= 32
                for st, _ph, _pl, _rt, gn, _t in HEADS:
                    if x[gn] != 0 and self.distance(x[st]) <= 32:
                        near = True
                if near:
                    x[0x03] = 0
        if x[0x03] == 0 and x[0x06] == 0 and x[0x18] == 0:
            x[0x03] = 1
            x[0x04] = 0
        if x[0x53] >= SILENT_STOP and not x[0x46]:   # four seconds of silence in: no loop, no tail, record again (not frozen)
            self.quiet()
            x[0x06] = x[0x04] = 0
            x[0x03] = 1
        gt = GRAIN_MIN + hi(mpy(p[0x2] & 0x7fffff, GRAIN_RANGE))  # SHAP: the grain's length
        rmin = min(abs(x[rt]) for rt in (0x0f, 0x62, 0x67))   # the slowest head (last call's rates)
        k, cap = (5, CAP_QUARTER) if rmin < QSPEED else (3, CAP_SLOW) if rmin < SLOW else (2, CAP_FAST)
        if gt > cap:
            gt = cap
        g = x[0x16]
        if g == 0:                          # the first call: at once
            g = gt
        elif gt > g + len(frames):
            g += len(frames)
        elif gt < g - len(frames):
            g -= len(frames)
        else:
            g = gt
        if g > cap:                         # a slower head: the cap applies at once, the ring must hold it
            g = cap
        x[0x16] = g
        x[0x5b] = k * g                     # the ring a window needs ahead of the writer, past the reach
        x[PW] = g - 1
        self.fade(x[PW])
        if x[0x07] >= x[0x19]:
            self.event()
        n = len(frames)
        self.pick(n)
        if x[0x1d] != SPARK:                # one head a call detuned at random around its rate: grains blur
            h = x[0x63]
            x[0x63] = 0 if h == 2 else h + 1
            j = hi(mpy(lim(w56((ld(self.rand()) - ld(0x400000)) << 1)), DETUNE))
            base = x[BASES[h]]
            x[HEADS[h][3]] = hi(mpy(base, j) + ld(base))
        for h, (st, ph, pl, _rt, gn, _t) in enumerate(HEADS):
            # each head's gain an eighth of the way to its target a call: TYPE's, or nothing while the writer nears a
            # window it still plays (then, close enough, it takes the newest window, faded out by then)
            tgt = self.target(h)
            if x[st] != x[PS]:
                d = self.distance(x[st])
                if d <= ZONE:
                    tgt = 0
                if x[0x06] and d <= NEAR:
                    x[st], x[ph], x[pl] = x[PS], 0, 0
            x[gn] = hi(ld(x[gn]) + ((ld(tgt) - ld(x[gn])) >> 3))
        if x[0x1d] == SPARK:                # the side: none for SPARK (its onsets ping-pong)
            x[SIDE0] = x[0x3c] = x[0x3d] = 0
        else:                               # CLOUD, ORBIT: each grain a new place within WIDE, at the gains now
            for h, (st, *_r) in enumerate(HEADS):
                if x[st] != x[PREV[h]]:
                    x[PREV[h]] = x[st]
                    x[PANS[h]] = lim(mpy(lim(w56((ld(self.rand()) - ld(0x400000)) << 1)), x[0x4e]))
            narrow = lim(ld(0x7fffff) - ld(x[0x4f] >> 1))   # BLUR's diffusion is mono: the side narrows to half at 127
            x[SIDE0] = lim(mpy(lim(mpy(x[0x6b], x[PANS[0]])), narrow))
            x[0x3c] = lim(mpy(lim(mpy(x[0x64], x[PANS[1]])), narrow))
            x[0x3d] = lim(mpy(lim(mpy(x[0x69], x[PANS[2]])), narrow))
        # P: 1 while a loop plays, else 0 (a tail echoes over the whole track)
        x[0x3f] = 0x7fffff if x[0x06] else 0
        # TONE: the grains' low-pass coefficient, 0.03 (about 200 Hz) at 0 to whole at 127, on a squared curve
        t = x[0x51]
        x[0x4a] = hi(mpy(lim(mpy(t, t)), TONE_RANGE) + ld(TONE_MIN))
        x[0x47] = 0 if x[0x46] else x[0x03]  # the writer's step: none while frozen
        # The heads read a call's samples before the ring takes any of them. No head that sounds is that close to the
        # writer; between textures one may be, unheard, and 0.1.0, sample by sample, read some of these words sooner.
        self.writes = []
        out = [self.sample(left, right) for left, right in frames]
        for at, word in self.writes:
            self.ring[at] = word
        x[0x07] += n
        x[0x53] = min(x[0x53] + n, SILENT_MAX)
        if x[0x54] >= 64:
            x[0x53] = 0
        x[0x54] = 0
        if x[0x03]:
            x[0x04] = min(x[0x04] + n, FRESH_MAX)
        return out

    def quiet(self):
        """Nothing sounding: the level, its target and rate, and the tail's flag at rest."""
        x = self.x
        x[0x18] = x[0x15] = x[0x20] = x[0x17] = 0

    def event(self):
        x = self.x
        x[0x07] -= x[0x19]                  # what is left is how late this event is
        if x[0x07] >= x[0x19]:
            x[0x07] = 0
        if x[0x06]:
            x[0x09] -= 1
            if x[0x09] != 0:
                x[0x0a] += 1
                self.setrep()
                return
            self.chunk()                    # a chunk is over
            x[0x42] -= 1
            if x[0x42] > 0:                 # the loop goes on through its slice of TIME
                self.start()
                return
            x[0x06] = 0                     # the loop is over: its heads loop on into the tail, steady in pitch
            x[0x18] = 1
            x[0x20] = 0
            x[0x17] = x[0x32]
            x[0x63] = x[0x68] = 0
        else:
            self.chunk()
        x[0x19] = x[0x08]
        if x[0x41] != 0:                    # decided only on TIME's grid
            return
        if x[0x53] >= SILENT and not x[0x46]:   # and not after a second of silence in (frozen: the held ring plays on)
            return
        if x[0x04] < x[0x08]:
            return
        r = self.rand()
        if x[0x1f] - r <= 0 and not x[0x46]:   # frozen: every slice, an endless pad
            return
        if x[0x03] == 0:                    # a tail froze the ring: end it, record again, wait for a fresh chunk
            self.quiet()
            x[0x04] = 0
            x[0x03] = 1
            return
        x[0x42] = x[0x40]
        self.start()

    def chunk(self):
        x = self.x
        x[0x41] += 1
        if x[0x41] >= x[0x40]:
            x[0x41] = 0

    def fade(self, w):
        """The heads' fade for a window of w + 1: F = (w + 1) x SHAP's share, at least 64, at most half the window (so a
        short window still reaches full level), never under 5; K = 2^25 / F."""
        x = self.x
        f = hi(mpy(w + 1, x[0x33]))
        if f < FADE_MIN:
            f = FADE_MIN
        h = (w + 1) >> 1
        if f > h:
            f = h
        if f < FADE_FLOOR:
            f = FADE_FLOOR
        x[0x13] = div(4 << 24, f)

    def target(self, h):
        """Head h's gain for TYPE: CLOUD a third each; ORBIT and SPARK 1/2, 1/4, 1/4."""
        if self.x[0x1d] == CLOUD:
            return THIRD
        return (HALF, QUARTER, QUARTER)[h]

    def speed(self):
        """A random index into T0."""
        return hi(mpy(self.rand(), 4))

    def pick(self, n):
        """The newest window, a call's grain: somewhere in the recent audio, at least a grain and 64 samples behind the
        writer. CLOUD sprays it at random over RPT eighths of the ring, SPARK over two grains; ORBIT sweeps it back and
        forth over RPT grains, with an eighth of them at random. The spray stops three grains and MARGIN short of the
        ring's far end."""
        x = self.x
        g = x[0x16]
        if x[0x1d] == CLOUD:
            reach = x[0x21] * SPRAY
        elif x[0x1d] == ORBIT:
            reach = x[0x21] * g
        else:
            reach = 2 * g
        top = R - x[0x5b] - MARGIN
        if reach > top:
            reach = top
        if x[0x1d] == ORBIT:
            x[PHASE] = (x[PHASE] + n * x[SWEEP]) & 0x7fffff
            ph = x[PHASE]
            tri = ph << 1 if ph < HALF else (0x7fffff - ph) << 1
            j = hi(mpy(tri, reach - (reach >> 3))) + hi(mpy(self.rand(), reach >> 3))
        else:
            j = hi(mpy(self.rand(), reach))
        s = x[0x02] - (g + 64 + j)
        if s < 0:
            s += R
        x[0x6e] = s
        x[PS] = x[0x00] + s

    def start(self):
        """A chunk of the texture starts. One starting from silence sets every head on the newest window at once; one
        starting while heads still sound (the next chunk, or over a tail) leaves each head to take it at its next wrap."""
        x = self.x
        fresh = x[0x06] == 0 and x[0x18] == 0
        late = x[0x07]
        x[0x06] = x[0x03] = 1               # it always records: its windows lie behind the writer
        x[0x0a] = x[0x18] = 0
        x[0x20] = 0x7fffff
        x[0x17] = x[0x32]                   # it swells in at TAIL's rate, as it will fade (SPARK plucks at once below)
        kind, var = x[0x1d], x[0x1e]
        x[0x45] = 1                         # SPARK: RPT onsets a chunk
        if kind == SPARK:
            x[0x45] = x[0x21]
        x[0x34] = x[0x08]
        x[0x6d] = div(2 * x[0x08], x[0x45])
        x[0x0f] = x[0x62] = x[0x67] = ONE
        if kind == CLOUD:
            if var == 1:
                x[0x62] = x[0x67] = 0x400000                     # B: two heads an octave up, a shimmer
            elif var == 2:
                x[0x62] = s24(REVERSE)                            # C: one head reversed
            elif var == 3:
                x[0x62], x[0x67] = DEEP[1], DEEP[2]               # D: deep, an octave and a fifth down
        elif kind == ORBIT:
            if var == 3:
                x[0x62] = x[0x24 + self.speed()]
                x[0x67] = x[0x24 + self.speed()]
            else:
                x[0x62] = x[0x36 + 2 * var]
                x[0x67] = x[0x37 + 2 * var]
            x[SWEEP] = div(1 << 24, x[0x34] << ORBIT_SWEEP[var])
        x[0x12], x[0x2d], x[0x3e] = x[0x0f], x[0x62], x[0x67]   # the rates before detune
        if fresh:                           # from silence: every gain at TYPE's at once
            x[0x6b], x[0x64], x[0x69] = self.target(0), self.target(1), self.target(2)
        if fresh and kind != SPARK:         # from silence: every head on the newest window now, on time, heads 1 and 2
            for h, (st, ph, pl, rt, _gn, _t) in enumerate(HEADS):   # a third and two thirds into it (so they wrap apart)
                x[st], x[pl] = x[PS], 0
                x[ph] = late + (0, hi(mpy(x[PW], THIRD)), hi(mpy(x[PW], 0x555555)))[h]
                if x[rt] < 0:
                    x[ph] = x[PW] - 1 - late
        x[0x09] = x[0x45]
        self.setrep()

    def setrep(self):
        """An event within the chunk: SPARK's next onset, on time (every head on the newest window at its start, at
        the onset's step, the level whole and decaying at TAIL's rate), its ping-pong; or the chunk's one event."""
        x = self.x
        k = x[0x0a]
        if x[0x1d] == SPARK:
            var = x[0x1e]
            if var == 3:
                r = x[0x24 + self.speed()]
            else:
                r = x[(0x28, 0x6f, 0x73)[var] + (k & 3)]
            for st, ph, pl, rt, _gn, _t in HEADS:
                x[st], x[ph], x[pl] = x[PS], x[0x07], 0
                x[rt] = r
            x[0x62] = lim(-ld(r))                                 # the second reversed, from the grain's end
            x[0x60] = x[PW] - 1 - x[0x07]
            x[0x67] = r >> 1                                      # the third an octave down
            x[0x15] = 0x7fffff
            x[0x20] = 0
            x[0x17] = x[0x32]
            p = x[0x4e] if k & 1 == 0 else lim(-ld(x[0x4e]))   # WIDE: onsets ping-pong
        else:                               # CLOUD and ORBIT: no ping-pong (WIDE spreads heads 1 and 2, in the call)
            p = 0
        per = x[0x6d]
        x[0x19] = per
        if x[0x09] == 1:                    # the chunk's last event takes what is left of it: the texture keeps the grid
            x[0x19] = x[0x34] - (x[0x45] - 1) * per
        x[0x52] = p
        a = ld(0x7fffff) - ld(p)
        if a - ld(0x7fffff) >= 0:
            a = ld(0x7fffff)
        b = ld(0x7fffff) + ld(p)
        if b - ld(0x7fffff) >= 0:
            b = ld(0x7fffff)
        x[0x4d], x[0x4c] = lim(a), lim(b)

    def head(self, st, ph, pl, rt, gn, out):
        """One read head: its position wraps inside the newest window's length at its rate, and at a wrap it takes the
        newest window, where its fade is nothing; faded by how far it is from the window's ends; an interpolated read;
        the faded read to its scratch word."""
        x, ring = self.x, self.ring
        a = ld(x[ph]) + (x[pl] & 0xffffff)
        a = w56(a + (ld(x[rt]) >> 21))
        w = x[PW]
        fwd = ld(w) if a - ld(w) >= 0 else 0
        a -= fwd
        back = ld(w) if a < 0 else 0
        a += back
        if a - ld(w) >= 0:                  # still past the end (the window shrank under it): its start
            a = 0
        if fwd + back != 0:
            x[st] = x[PS]
        x[ph], x[pl] = hi(a), a & 0xffffff
        fh = (a & 0xffffff) >> 1
        b = ld(w) - a                       # the fade: min(p, W - p) x K
        m = b if a - b > 0 else a
        e = lim(w56(mpy(hi(m), x[0x13]) << 22))
        e = lim(mpy(e, e))                  # squared: a grain starts and ends without a corner
        i = (x[st] - x[0x00] + hi(a)) % R
        s0, s1 = ring[i], ring[(i + 1) % R]
        v = hi(mac(ld(s0), lim(ld(s1) - ld(s0)), fh))
        x[out] = lim(mpy(e, v))

    def sample(self, left, right):
        x = self.x
        x[0x1b] = hi(((ld(x[0x1a]) - ld(x[0x1b])) >> 6) + ld(x[0x1b]))
        m = x[0x1b]
        x[0x43] = lim(mpy(m, THIRD) + ld(m))                  # D: the loop's gain, whole at MIX 96
        x[0x44] = lim(w56((ld(0x7fffff) - ld(m)) << 2))       # K: the dry's ceiling, none at MIX 127
        x[0x2e], x[0x2f] = left, right
        u = lim((ld(left) + ld(right)) >> 2)
        x[0x54] = max(x[0x54], abs(u))      # the input's mono word: the silence watch hears the track, not the feedback
        if x[0x47]:                         # a frozen ring is not written (0.1.0 kept writing the word under the writer)
            self.writes.append((x[0x02], lim(ld(u) + mpy(x[0x31], x[0x50]))))   # with FDBK's share of the last sample's grains
            x[0x02] = (x[0x02] + 1) % R
        for h in HEADS:
            self.head(*h)
        acc = mac(mac(mpy(x[0x55], x[0x6b]), x[0x56], x[0x64]), x[0x57], x[0x69])
        y = x[0x49]                         # TONE: a one-pole low-pass on the grains' sum (before the feedback point)
        x[0x49] = hi(mpy(lim(acc - ld(y)), x[0x4a]) + ld(y))
        g = x[0x15]                         # the loop's level
        # the dry ducks under the loop as its level rises
        a = ld(0x7fffff) - ld(lim(mpy(lim(mpy(x[0x3f], g)), x[0x43])))
        if a - ld(x[0x44]) > 0:
            a = ld(x[0x44])
        x[0x1c] = lim(a)
        # BLUR: two all-passes in series (w = in + g z, out = z - g w), then BLUR's share of them
        t = x[0x49]
        a = ld(t)
        for i, line in enumerate(self.lines):
            z = line[self.taps[i]]
            a = a + mpy(z, AP)
            wv = lim(a)
            line[self.taps[i]] = wv
            self.taps[i] = (self.taps[i] + 1) % len(line)
            a = ld(z) - mpy(wv, AP)
        d = lim(a)
        x[0x48] = hi(mpy(lim(ld(d) - ld(t)), x[0x4f]) + ld(t))
        sd = mac(mac(mpy(x[0x55], x[SIDE0]), x[0x56], x[0x3c]), x[0x57], x[0x3d])   # the side: each head at its place
        x[0x5a] = hi(mpy(lim(sd - ld(x[0x5a])), x[0x4a]) + ld(x[0x5a]))   # through TONE's low-pass, as the grains are
        x[0x77] = x[0x5a]
        w = lim(w56(ld(x[0x48]) << 1))       # x 2: half the mono sum, level with a mono sample
        wet = lim(mpy(w, g))
        x[0x31] = wet
        wd = lim(mpy(wet, x[0x43]))
        sg = lim(w56(mpy(lim(mpy(x[0x77], g)), x[0x43]) << 1))
        x[0x15] = hi(mpy(lim(ld(x[0x20]) - ld(g)), x[0x17]) + ld(g))   # the level toward its target
        return (lim(mac(mpy(wd, x[0x4c]), left, x[0x1c]) + ld(sg)),
                lim(mac(mpy(wd, x[0x4d]), right, x[0x1c]) - ld(sg)))


def pblock(values, raw=None):
    """dsp_host's parameter block for slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, base=0x4000):
    m = Model(base)
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        p = pblock(cur, raw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            if not part:
                continue
            for l, r in m.call(part, p):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
