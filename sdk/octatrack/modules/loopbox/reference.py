"""Loopbox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). The design is original: a capture ring in the FX2 slot's buffer, a slice
clock at the project tempo, and at each slice a decision (ACT) to loop the latest audio with three read heads, as
LAYER (heads at different speeds), DUB (sound-on-sound: the live track recorded into the loop as it plays, the
old passes fading) or SLIDE (two overlapping heads gliding evenly in pitch), each with variations A-D. Each head fades by its own position in its
window, and takes the newest window when it wraps, where its fade is nothing: loops overlap and change over without
a click. A smooth level rises when a loop starts and falls into the tail when it ends. No product's code, tables or
names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("TIME", "ACT", "SHAP", "RPT", "MIX", "TAIL", "TYPE", "DIRT", "VAR", "WIDE", "RAND", "DGRD")
TYPE_SLOT, VAR_SLOT = 6, 8
DEFAULTS = (2, 64, 32, 1, 64, 64, 0, 0, 0, 0, 0, 0)
DEAREST = (0, 127, 127, 7, 127, 127, 1, 127, 3, 127, 127, 127)
TYPE_NAMES = ("LAYER", "DUB", "SLIDE")
VAR_NAMES = ("A", "B", "C", "D")
TIME_LABELS = ("1/64", "1/32", "1/16", "1/8", "1/4", "1/2")
LAYER, DUB, SLIDE = 0, 1, 2

R = 15870               # the ring: words of the FX2 slot's buffer, ending at +$3DFD
FRESH_MAX = R - 16      # captured samples counted up to this
LMAX = 7900             # a chunk: a slice longer than this plays as 2, 4, 8, 16 or 32 chunks that fit (two and a margin in the ring)
# 2 x samples-per-note x tempo24 for each TIME (samples a beat = 63,504,000 / tempo24): (high word, low word)
TIME_DIVIDENDS = ((0, 0x791fd0), (0, 0xf23fa0), (1, 0xe47f40), (3, 0xc8fe80), (7, 0x91fd00), (15, 0x23fa00))
ONE = 0x200000          # a rate of 1 (Q21)
T0 = (0x080000, 0x100000, 0x400000, 0x600000)        # speeds: 0.25, 0.5, 2, 3 (Q21)
LN = (0x58b90c, 0x2c5c86, 0x2c5c86, 0x464faa)        # |ln T0| / 2 (Q23), for an even glide
# LAYER's second and third heads for VAR A-C (Q21): an octave up and down; a fifth up and a fourth down; reversed and an octave down
LAYERS = (0x400000, 0x100000, 0x2ff222, 0x17f911, 0xe00000, 0x100000)
REVERSE = 0xe00000      # -1 (Q21)
UP, DOWN = 2, 1         # SLIDE's targets, as T0 indexes: an octave up, an octave down
ACT_SCALE = 0x5a0000    # ACT 127 loops about 70 % of the slices
MASKS = (0xffffff, 0xfff000, 0xffc000, 0xff8000, 0xff0000, 0xfe0000, 0xfc0000, 0xf80000)  # DIRT's crush, by DIRT / 16
DRIVE = 0x600000        # DIRT's drive: x (1 + 3 DIRT), as (1/4 + 3/4 DIRT) x 4, then x (1 - DIRT / 2)
THIRD = 0x2aaaab        # 1/3: D = MIX + MIX/3, whole at MIX 96
TAIL_MIN, TAIL_RANGE = 0x1b6, 0x64ea   # the tail's decay a sample: about 3 s to -60 dB at TAIL 127, 50 ms at 0
TAIL_END = 0x2000       # -72 dB: the tail is over
ATTACK = 0x009445       # the level's rise a sample when a loop starts: a 5 ms time constant
SILENT, SILENT_STOP, SILENT_MAX = 44100, 176400, 0x100000   # the silence watch: no new loop, then nothing
FADE_MIN = 64           # a head's fade is at least 64 samples, or half its window if that is shorter, and never under 5:
FADE_FLOOR = 5          # K = 2^25 / F stays a word; F >= W / 64 keeps min(p, W - p) x K x 2^22 a 56-bit sum
NEAR = 64               # a head whose window the writer comes this close to takes the newest window at once
ZONE = NEAR + 1024      # ... after fading out from here, over 64 blocks
CHUNK = 8               # the engine works a call through in chunks of at most this many samples, a stage at a time: the ring
#                         takes a chunk's input, then each head runs over the chunk (0.1.1 did both sample by sample: CHUNK 1)
DUB_IN = (0x400000, 0x266666, 0x133333, 0x07ae14)   # DUB A-D: the live track's share of each pass (1 - what a pass keeps:
#   A 0.5, B 0.7, C 0.85, D 0.94 of the old layers)
HALF, QUARTER = 0x400000, 0x200000
SEED = 0x123456
LFSR_TAPS = 0xe10000


def notes():
    """The constants' formulas, for test_reference.py."""
    return {
        "dividends": [2 * round(63504000 / d) for d in (16, 8, 4, 2, 1, 0.5)],
        "T0": [round(r * (1 << 21)) for r in (0.25, 0.5, 2, 3)],
        "LN": [round(abs(math.log(r)) / 2 * Q) for r in (0.25, 0.5, 2, 3)],
        "LAYERS": [round(r * (1 << 21)) & 0xffffff for r in (2, 0.5, 2 ** (7 / 12), 2 ** (-5 / 12), -1, 0.5)],
        "ATTACK": round((1 - math.exp(-1 / (0.005 * FS))) * Q),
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
GLIDES = ((0x62, 0x63), (0x67, 0x68))   # SLIDE's two heads: rate and its change a block
DUB_KEEP = 0x79         # 1 while a DUB loop goes on: its next chunk keeps the window
PS, PW = 0x10, 0x11     # the newest window: start (Y) and W, which every head takes at its next wrap


class Model:
    """One instance of engine.asm on a buffer at `base`. call(frames, p) runs one proc on [(left, right)] with the
    parameter block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000, ring=None):
        self.x = [0] * 0x7b
        self.ring = ring if ring is not None else [0] * R
        x = self.x
        x[0x00] = x[0x0b] = x[0x78] = x[0x7a] = x[PS] = base
        x[0x01] = 1 if ld(base) - ld(0x4000) >= 0 else 0
        x[0x03] = 1
        x[0x14] = s24(0xffffff)
        x[0x05] = SEED
        x[0x24:0x28] = list(T0)
        x[0x28:0x2c] = list(LN)
        x[0x36:0x3c] = [s24(v) for v in LAYERS]
        x[0x58:0x60] = [s24(v) for v in MASKS]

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
        x[0x1f] = lim(mpy(p[0x1] & 0x7fffff, ACT_SCALE))
        x[0x33] = 0x20000 + hi(mpy(p[0x2] & 0x7fffff, 0x3e0000))   # the fade's share of a window: 1/64 to 1/2
        x[0x21] = stepped(p[0x3], 7) + 1
        t5 = p[0x5] & 0x7fffff
        s = lim(ld(0x7fffff) - ld(t5))
        x[0x32] = lim(mpy(lim(mpy(s, lim(mpy(s, s)))), TAIL_RANGE) + ld(TAIL_MIN))
        m = p[0x4] & 0x7fffff
        x[0x1a] = 0x7fffff if m >= 0x7f0000 else m
        x[0x1d] = stepped(p[0xc], 2)
        x[0x1e] = stepped(p[0xd], 3)
        x[0x51] = (p[0xc] & 0x00ff00) << 8              # DIRT, slot 7
        x[0x4e] = (p[0xd] & 0x00ff00) << 8              # WIDE, slot 9
        x[0x4f] = p[0xe] & 0x7f0000                     # RAND, slot 10
        x[0x50] = (p[0xe] & 0x00ff00) << 8              # DGRD, slot 11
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
        if x[0x53] >= SILENT_STOP:          # four seconds of silence in: no loop, no tail, record again
            self.quiet()
            x[0x06] = x[0x04] = 0
            x[0x03] = 1
        if x[0x07] >= x[0x19]:
            self.event()
        n = len(frames)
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
        if x[0x1d] == DUB:                  # the side: WIDE spreads heads 1 and 2 (LAYER, SLIDE) at their gains now
            x[0x3c] = x[0x3d] = 0
        else:
            x[0x3c] = lim(mpy(x[0x64], x[0x4e]))
            x[0x3d] = lim(-mpy(x[0x69], x[0x4e]))
        for rt, gl in GLIDES:               # SLIDE's glides: x (1 + c x frames / 16) a call, even in semitones
            c = lim(w56(mpy(x[gl], n << 18) << 1))
            x[rt] = hi(mpy(x[rt], c) + ld(x[rt]))
        # P: 1 while a loop plays, else 0 (a tail echoes over the whole track)
        x[0x3f] = 0x7fffff if x[0x06] else 0
        # DUB: while a DUB loop plays, head 0 writes back s0 x (1 - IN) + the input x IN ($12 = -IN, $35 = IN); else
        # nothing (the write leaves the ring as it was). Recording waits for the other heads' silence (43 ms at most after
        # TYPE is turned to DUB): they read the same window.
        x[0x12] = x[0x35] = 0
        if x[0x06] and x[0x1d] == DUB and x[0x64] + x[0x69] == 0:
            x[0x35] = DUB_IN[x[0x1e]]
            x[0x12] = s24(-DUB_IN[x[0x1e]])
        # DIRT, and in a tail DGRD x how far it has faded: the crush, the hold, the drive
        d = x[0x51]
        if x[0x18]:
            d = lim(ld(d) + mpy(lim(ld(0x7fffff) - ld(x[0x15])), x[0x50]))
        x[0x46] = s24((x[0x14] & 0xffffff) & (x[0x58 + (d >> 20)] & 0xffffff))
        x[0x47] = (d >> 19) + 1
        x[0x4a] = lim(mpy(d, DRIVE) + ld(0x200000))
        x[0x4b] = lim(ld(0x7fffff) - ld(d >> 1))
        out = []
        for at in range(0, n, CHUNK):
            out += self.chunk_of(frames[at:at + CHUNK])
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
            if x[0x03] == 0:                # a DUB froze the writer: record again, from nothing captured
                x[0x03] = 1
                x[0x04] = 0
            x[0x18] = 1
            x[0x20] = 0
            x[0x17] = x[0x32]
            x[0x63] = x[0x68] = 0
        else:
            self.chunk()
        x[0x19] = x[0x08]
        if x[0x41] != 0:                    # decided only on TIME's grid
            return
        if x[0x53] >= SILENT:               # and not after a second of silence in
            return
        if x[0x04] < x[0x08]:
            return
        r = self.rand()
        if x[0x1f] - r <= 0:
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
        """Head h's gain for TYPE: LAYER 1/2, 1/4, 1/4; DUB head 0 whole; SLIDE heads 1 and 2 at 1/2."""
        kind = self.x[0x1d]
        if kind == LAYER:
            return (HALF, QUARTER, QUARTER)[h]
        if kind == SLIDE:
            return (0, HALF, HALF)[h]
        return (0x7fffff, 0, 0)[h]

    def speed(self):
        """A random index into T0."""
        return hi(mpy(self.rand(), 4))

    def glide(self, i):
        """The change a block that takes a rate of 1 to T0[i] over the chunk, evenly in semitones: ln(T) x 16 / chunk
        (Q23), negative for a slower speed."""
        x = self.x
        c = div(x[0x28 + i] << 6, x[0x34])
        return -c if i < 2 else c

    def start(self):
        """A chunk of the loop starts: the latest audio becomes the newest window. A loop starting from silence sets
        every head on it at once; one starting while heads still sound (the next chunk, or over a tail) leaves each
        head to take it at its next wrap."""
        x = self.x
        fresh = x[0x06] == 0 and x[0x18] == 0
        late = x[0x07]
        x[DUB_KEEP] = 1 if (x[0x1d] == DUB and x[0x06] == 1) else 0   # a DUB going on keeps its window
        x[0x06] = x[0x03] = 1               # a loop records: its window lies behind the writer
        if x[0x1d] == DUB:                  # but DUB stops the writer: the loop is recorded into in place
            x[0x03] = 0
        x[0x0a] = x[0x18] = 0
        x[0x20] = 0x7fffff
        x[0x17] = ATTACK
        x[0x45] = x[0x21]                   # RAND: a random number of loops, 1-8
        if x[0x4f] and x[0x4f] - self.rand() > 0:
            x[0x45] = hi(mpy(self.rand(), 8)) + 1
        x[0x34] = x[0x08]
        x[0x16] = lev = div(2 * x[0x08], x[0x45])   # the loop: a chunk / RPT
        if not x[DUB_KEEP]:
            s = x[0x02] - lev
            if s < 0:
                s += R
            x[0x6e] = s
            x[PS] = x[0x00] + s
            x[PW] = lev - 1
        kind, var = x[0x1d], x[0x1e]
        x[0x6c] = 1
        x[0x6d] = lev
        x[0x63] = x[0x68] = 0
        x[0x0f] = x[0x62] = x[0x67] = ONE
        if kind == LAYER:
            if var == 3:
                x[0x62] = x[0x24 + self.speed()]
                x[0x67] = x[0x24 + self.speed()]
            else:
                x[0x62] = x[0x36 + 2 * var]
                x[0x67] = x[0x37 + 2 * var]
            if x[0x4f] and x[0x4f] - self.rand() > 0:   # RAND: the second head at a random speed
                x[0x62] = x[0x24 + self.speed()]
            self.fade(x[PW])
        elif kind == SLIDE:
            up, down = UP, DOWN
            if var == 0:
                down = UP
            elif var == 1:
                up = DOWN
            elif var == 3:
                up = down = self.speed()
            if x[0x4f] and x[0x4f] - self.rand() > 0:   # RAND: a random target
                up = self.speed()
            x[0x63] = self.glide(up)
            x[0x68] = self.glide(down)
            self.fade(x[PW])
        else:                               # DUB: head 0 loops the window, the live track recorded into it
            self.fade(x[PW])
        if fresh:                           # from silence: every gain at TYPE's at once
            x[0x6b], x[0x64], x[0x69] = self.target(0), self.target(1), self.target(2)
        if fresh:                           # from silence: every head on the newest window now, on time
            for st, ph, pl, rt, _gn, _t in HEADS:
                x[st], x[pl] = x[PS], 0
                x[ph] = late
                if x[rt] < 0:
                    x[ph] = x[PW] - 1 - late
            if kind == SLIDE:
                x[0x65] = (x[PW] >> 1) + late   # the second loop half a window on
        x[0x09] = x[0x45]
        self.setrep()

    def setrep(self):
        """An event within the chunk: WIDE's spread (LAYER, SLIDE) or ping-pong (DUB)."""
        x = self.x
        k = x[0x0a]
        per = x[0x16]
        if x[0x1d] == DUB:                  # WIDE: the passes ping-pong; with RAND anywhere in it
            p = x[0x4e] if k & 1 == 0 else lim(-ld(x[0x4e]))
            if x[0x4f] and x[0x4f] - self.rand() > 0:
                r = self.rand()
                p = lim(mpy(lim(w56((ld(r) - ld(0x400000)) << 1)), x[0x4e]))
        else:                               # LAYER and SLIDE: no ping-pong (WIDE spreads heads 1 and 2, in the call)
            p = 0
        x[0x19] = per
        if x[0x09] == 1:                    # the chunk's last event takes what is left of it: the loop keeps the grid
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
        i = (x[st] - x[0x00] + hi(a)) % R
        s0, s1 = ring[i], ring[(i + 1) % R]
        if out == 0x55:                     # head 0: DUB's write back (s0 itself when not dubbing)
            ring[i] = lim(mac(mac(ld(s0), s0, x[0x12]), x[0x3e], x[0x35]))
        v = hi(mac(ld(s0), lim(ld(s1) - ld(s0)), fh))
        x[out] = lim(mpy(e, v))

    def chunk_of(self, frames):
        x, ring = self.x, self.ring
        words = [lim((ld(left) + ld(right)) >> 2) for left, right in frames]
        for v in words:
            ring[x[0x02]] = v
            x[0x54] = max(x[0x54], abs(v))      # the mono ring word: what a loop can replay
            x[0x02] = (x[0x02] + x[0x03]) % R
        reads = []
        for h in HEADS:
            for v in words:
                x[0x3e] = v                     # the input word, for DUB's write back
                self.head(*h)
                reads.append(x[h[5]])
        n = len(frames)
        return [self.sample(*frames[k], reads[k::n]) for k in range(n)]

    def sample(self, left, right, reads):
        x = self.x
        x[0x55], x[0x56], x[0x57] = reads
        x[0x1b] = hi(((ld(x[0x1a]) - ld(x[0x1b])) >> 6) + ld(x[0x1b]))
        m = x[0x1b]
        x[0x43] = lim(mpy(m, THIRD) + ld(m))                  # D: the loop's gain, whole at MIX 96
        x[0x44] = lim(w56((ld(0x7fffff) - ld(m)) << 2))       # K: the dry's ceiling, none at MIX 127
        x[0x2e], x[0x2f] = left, right
        acc = mac(mac(mpy(x[0x55], x[0x6b]), x[0x56], x[0x64]), x[0x57], x[0x69])
        rep = s24((hi(acc) & 0xffffff) & (x[0x46] & 0xffffff))
        x[0x30] = rep
        x[0x77] = lim(mac(mpy(x[0x56], x[0x3c]), x[0x57], x[0x3d]))   # the side: heads 1 and 2 apart
        c = x[0x48] - 1                     # DIRT's hold: a new sample every N
        if c <= 0:
            x[0x49] = rep
            c = x[0x47]
        x[0x48] = c
        rep = x[0x49]
        g = x[0x15]                         # the loop's level
        # the dry ducks under the loop as its level rises
        a = ld(0x7fffff) - ld(lim(mpy(lim(mpy(x[0x3f], g)), x[0x43])))
        if a - ld(x[0x44]) > 0:
            a = ld(x[0x44])
        x[0x1c] = lim(a)
        w = lim(w56(ld(rep) << 1))           # x 2: half the mono sum, level with a mono sample
        w = lim(w56(mpy(w, x[0x4a]) << 2))  # DIRT's drive, clipped at full scale
        w = lim(mpy(w, x[0x4b]))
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
