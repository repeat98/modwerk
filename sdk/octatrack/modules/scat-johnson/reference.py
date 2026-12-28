"""Scat Johnson's reference, imported by verify.py, perf.py and test_reference.py.

Models engine.asm on 24-bit words and a 56-bit accumulator, so dsp_host's render must match it to the bit
(verify.py). The design is original: the track's recent audio in a ring in the FX2 slot's buffer, a 1/16-step
grid at the project's tempo re-anchored by the track's own trigs, and at every step a seeded decision that starts
an event: the step that starts the event is captured while it plays, then repeated LEN steps long in units of
SIZE, each repeat pitched, reversed, filtered, gated or swapped for an earlier slice as its seeded card says.
No product's code, tables or names.
"""

FS = 44100.0
Q = 1 << 23
FULL = 0x7fffff

KNOBS = ("SEED", "DENS", "SIZE", "LEN", "GATE", "MIX", "MODE", "VARY", "PTCH", "REV", "FILT", "SWAP")
MODE_SLOT = 6
DEFAULTS = (0, 32, 3, 0, 127, 127, 3, 32, 64, 0, 64, 16)
DEAREST = (0, 127, 0, 7, 127, 127, 1, 127, 127, 127, 0, 127)
MODE_NAMES = ("EVEN", "RAND", "FILL", "E.STP", "R.STP", "F.STP")
SIZE_LABELS = ("1/64", "1/32", "1/24", "1/16", "1/8", "1/4")
LEN_LABELS = ("1", "2", "3", "4", "6", "8", "12", "16")
SIZE_DM = ((4, 1), (4, 2), (3, 2), (1, 1), (1, 2), (1, 4))   # ticks a step, ticks a unit
LEN_STEPS = (1, 2, 3, 4, 6, 8, 12, 16)

R = 15870               # the ring: words of the FX2 slot's buffer, ending at +$3DFD
LMAX = R - 48           # a capture: the writer freezes here, 48 words short of lapping its own start
HEAD_WRAP = R - 128     # the read head moves by R once past this: a 16-frame call at twice the speed stays in reach
STEP_DIVIDEND = (1, 0xe47f40)   # 2 x samples a 1/16 x tempo24 (63,504,000 / 4 x 2): floor(N / 2D) gives samples a step
CYCLE = 16              # the seeded pattern repeats every 16 steps
MARKS = 8
RATE_UP = (0x300000, 0x400000)      # Q21: a fifth up (1.5) and an octave up (2)
RATE_DOWN = (0x180000, 0x100000)    # a fourth down (0.75) and an octave down (0.5)
ATTACK = 0x40000        # an envelope rises in 32 samples
RELEASE = 0x20000       # and falls in 64
SILENT, SILENT_STOP, SILENT_MAX = 44100, 176400, 0x100000
K1, K2 = 0x6b2a4d, 0x3f1c7b   # the hash's odd constants
HALF = 0x400000


def g_table():
    """One-pole coefficients g = 1 - exp(-2 pi fc / fs) for 16 cutoffs from 120 Hz to 16 kHz, geometric, Q23."""
    import math
    out = []
    for k in range(16):
        fc = 120 * (16000 / 120) ** (k / 15)
        out.append(min(FULL, round((1 - math.exp(-2 * math.pi * fc / FS)) * Q)))
    return tuple(out)


GTAB = g_table()


# ---- the fixed-point model -------------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    """move a,x: saturating store of a 56-bit accumulator."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    return s24(a >> 24)


def lo(a):
    return (a >> 0) & 0xffffff


def ld(x):
    return s24(x) << 24


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def div(n, d):
    """The 24-step div routine: floor(N / 2D), N the 48-bit dividend, D positive (effects.md, Traps)."""
    return n // (2 * d)


def stepped(word, top):
    return min((word & 0x7f0000) >> 16, top)


def knob7(word):
    return (word & 0x7f0000) >> 16


def companion7(word):
    return (word & 0x007f00) >> 8


def ramp(v, step):
    """v + step, held inside [0, FULL]: a 56-bit add, cmp FULL / tgt, tst / tmi 0."""
    v = s24(v) + s24(step)
    if v > FULL:
        v = FULL
    if v < 0:
        v = 0
    return v


def mix_word(word):
    m = word & 0x7fffff
    return FULL if m >= 0x7f0000 else m


class Model:
    """One instance of engine.asm on a buffer at `base`. call(frames, p, a) runs one proc on [(left, right)] with
    the parameter block p (offset -> word) and the dispatcher's flag a (1: the call that carries the trig)."""

    def __init__(self, base=0x4000, ring=None):
        self.x = [0] * 0x60
        self.ring = ring if ring is not None else [0] * R
        x = self.x
        x[0x00] = base
        x[0x01] = 1 if ld(base) - ld(0x4000) >= 0 else 0
        x[0x03] = 1                     # the writer records
        x[0x0b] = 0xb40                 # 120 BPM until the tempo word arrives
        x[0x07] = 1                     # ticks a step
        x[0x24] = 1                     # ticks a unit
        x[0x1b] = FULL                  # cA: the filter passes
        x[0x46:0x56] = list(GTAB)

    # -- hashing: every decision is a function of (SEED, position) only
    @staticmethod
    def hash(v):
        v = s24(v)
        h1 = s24(hi(mpy(v, K1)) ^ v)
        h2 = s24(hi(mpy(h1, K2)) ^ ((h1 & 0xffffff) >> 9))
        return h2 & 0xffffff

    @staticmethod
    def c7(h):
        return h & 0x7f                                 # the low byte spreads evenly; the high one does not

    def unit_hash(self, j, salt):
        return self.hash(self.x[0x23] ^ ((j << 16) | (salt << 8)))

    # -- the call
    def call(self, frames, p, a=1, stopped=None):
        """stopped: the transport word the base's stream carries this call (1 stopped), None without a lane."""
        x = self.x
        if x[0x01] == 0:
            return list(frames)
        n = len(frames)
        # knobs, once a call
        x[0x2a] = knob7(p[0x0])                         # SEED
        x[0x2b] = knob7(p[0x1])                         # DENS
        x[0x2c] = stepped(p[0x2], 5)                    # SIZE
        x[0x2d] = stepped(p[0x3], 7)                    # LEN
        x[0x2e] = knob7(p[0x4])                         # GATE
        x[0x2f] = mix_word(p[0x5])                      # MIX
        x[0x30] = stepped(p[0xc], 5)                    # MODE
        x[0x31] = companion7(p[0xc])                    # VARY
        x[0x32] = knob7(p[0xd])                         # PTCH
        x[0x33] = companion7(p[0xd])                    # REV
        x[0x34] = knob7(p[0xe])                         # FILT
        x[0x35] = companion7(p[0xe])                    # SWAP
        self.period = CYCLE
        if x[0x30] >= 3:
            x[0x30] -= 3
            self.period = x[0x35] or CYCLE
            x[0x35] = 0
        # tempo24, clean; none or under 30 BPM is 120, over 300 is 300
        t = s24(s24(p.get(0x13, 0)) >> 8)
        if t < 0x2d0:
            t = 0xb40
        if t > 0x1c20:
            t = 0x1c20
        d, m = SIZE_DM[x[0x2c]]
        if t != x[0x0b] or d != x[0x07] or x[0x05] == 0:
            x[0x0b] = t
            x[0x07] = d
            x[0x24] = m
            h, l = STEP_DIVIDEND
            x[0x57] = div((h << 24) | l, t) >> 1
            x[0x05] = t * d
            x[0x0a], x[0x3a] = divmod(15_876_000, x[0x05])
            x[0x39] = 0
        x[0x24] = m
        # a frozen writer: a capture that reached LMAX
        if x[0x0f] and x[0x56] and x[0x03]:
            got = x[0x02] - x[0x14]
            if got < 0:
                got += R
            if got >= LMAX:
                x[0x03] = 0
                x[0x15] = x[0x12]               # the whole limit: a repeat finds the writer frozen and keeps it
        # after four seconds of silence in: no event, the cycle starts again at the next hit
        if x[0x0c] >= SILENT_STOP:
            if x[0x0f]:
                self.end_event()
            x[0x09] = self.period - 1
        # the transport (the base's stream; no lane reads as running): a stop ends the event, and while stopped with
        # no event the clock waits at the cycle's end, armed, so the cycle starts at step 0 on the first hit or as
        # the transport runs again
        st = 1 if stopped else 0
        if st and not x[0x36] and x[0x0f]:
            self.end_event()
        if st and x[0x38]:                              # a hit under the flag counts as PLAY's for 8 calls only:
            x[0x38] -= 1                                # the flag falling later (a hit played while stopped) is
        if not st and x[0x36] and not x[0x38]:          # PLAY all the same, step 0
            if x[0x0f]:
                self.end_event()
            x[0x37] = 1
            x[0x09] = self.period - 1
        x[0x36] = st
        x[0x0e] = st
        if not st:
            x[0x38] = 0
        if st and not x[0x0f] and not x[0x38]:
            x[0x06] = x[0x39] = 0
            x[0x08] = 0
            x[0x09] = self.period - 1
            x[0x37] = 1
        # the trig: this call starts at the track's own hit (a = 1 after the dispatcher's split)
        trig = p.get(0x12, 0) & 0x008000
        boundary = False
        carry, fraction = divmod(x[0x39] + x[0x3a], x[0x05])
        if a and trig:
            into = x[0x08] * x[0x0a] + x[0x06]
            x[0x06] = x[0x39] = 0
            x[0x08] = 0
            if into >= x[0x57] or x[0x0c] >= SILENT_STOP or x[0x37]:   # the first hit after a stop is step 0
                boundary = True
                if x[0x37]:                             # PLAY: the same start however long the stop or its silence,
                    x[0x0c] = 0                         # and no SWAP from before it; a hit ahead of the stream's
                    x[0x44] = 0                         # flag runs the clock, the flag's fall is no second step 0
                    x[0x38] = 8 if st else 0
                x[0x37] = 0
        elif x[0x37] and not st:                        # the transport runs again before any hit: step 0 now
            x[0x37] = 0
            x[0x0c] = 0
            x[0x44] = 0
            x[0x06] = x[0x39] = 0
            x[0x08] = 0
            boundary = True
        elif x[0x06] >= x[0x0a] + carry:
            x[0x39] = fraction
            x[0x06] -= x[0x0a] + carry
            if x[0x06] >= x[0x0a]:
                x[0x06] = 0
            x[0x08] += 1
            if x[0x08] >= x[0x07]:
                x[0x08] = 0
                boundary = True
            else:
                self.tick(step=False)
        if boundary:
            x[0x09] = x[0x09] + 1 if x[0x09] + 1 < self.period else 0
            self.tick(step=True)
        # a unit held back until the gate closed starts now: the head never jumps while the gate is open
        if x[0x22] and x[0x1e] == 0:
            x[0x22] = 0
            self.start_unit()
        # the gate: release once the unit has played its share
        if x[0x0f] and not x[0x56]:
            if x[0x13] >= x[0x19]:
                x[0x1f] = s24(-RELEASE)
        # the read head within one ring length of its anchor: the chip's modulo addressing wraps only once (#2756)
        if x[0x17] >= HEAD_WRAP:
            x[0x17] -= R
        elif x[0x17] < -HEAD_WRAP:
            x[0x17] += R
        listen = not x[0x0f] and x[0x20] == 0 and x[0x1e] == 0
        out = [self.sample(left, right, listen) for left, right in frames]
        x[0x06] += n
        x[0x13] += n
        x[0x0c] = min(x[0x0c] + n, SILENT_MAX)
        if x[0x0d] >= 64:
            x[0x0c] = 0
        x[0x0d] = 0
        return out

    # -- a tick boundary (every 1/d step), or a step boundary
    def tick(self, step):
        x = self.x
        if x[0x03]:                                     # a mark: where this tick starts in the ring
            x[0x3c + (x[0x45] & 7)] = x[0x02]
            x[0x45] = (x[0x45] + 1) & 7
            if x[0x44] < MARKS:
                x[0x44] += 1
        if x[0x0f]:
            x[0x25] += 1                                # ticks into the unit
            if x[0x25] >= x[0x24]:
                x[0x25] = 0
                x[0x10] += 1
                if x[0x10] >= x[0x11]:
                    self.end_event()
                elif x[0x1e]:                           # the gate still open: close it, the unit waits for it
                    x[0x1f] = s24(-RELEASE)
                    x[0x22] = 1
                else:
                    self.start_unit()
        if step and not x[0x0f] and x[0x0c] < SILENT:
            self.decide()

    def decide(self):
        x = self.x
        seed, dens, p = x[0x2a], x[0x2b], x[0x09]
        h0 = self.hash((seed << 16) | (p << 8))
        mode = x[0x30]
        if mode == 0:                                   # EVEN: DENS of 16 steps, spread, rotated by the seed
            k = (dens + 4) >> 3
            rot = self.hash((seed << 16) | 0xff00) & 15
            on = ((((p + rot) & 15) * k) & 15) < k
        elif mode == 1:                                 # RAND: each step its own chance
            on = self.c7(h0) < dens
        else:                                           # FILL: the chance grows toward the end of the cycle
            on = self.c7(h0) < min(127, (2 * dens * (p + 1)) // self.period)
        if not on:
            return
        x[0x23] = h0
        d, m = x[0x07], x[0x24]
        units = LEN_STEPS[x[0x2d]] * d
        if m == 2:
            units >>= 1
        elif m == 4:
            units >>= 2
        hv = self.unit_hash(0xff, 0)
        if self.c7(hv) < x[0x31] and units <= 64:       # VARY: twice as many, shorter units' worth of repeats
            units <<= 1
        x[0x11] = max(2, units)
        x[0x0f] = 1
        x[0x10] = 0
        x[0x25] = 0
        x[0x14] = x[0x02]                               # the capture starts at the writer, now
        u = x[0x0a] * m
        x[0x12] = min(u, LMAX)
        x[0x03] = 1
        self.start_unit()

    def start_unit(self):
        x = self.x
        j = x[0x10]
        x[0x13] = 0
        hs = self.unit_hash(j, 1)                       # SWAP's card and its reach
        swap = 0
        if self.c7(hs) < x[0x35] and x[0x44] == MARKS:
            k = (1 + ((hs >> 7) & 3)) * x[0x24]
            if k < MARKS:
                mark = x[0x3c + ((x[0x45] - 1 - k) & 7)]
                back = x[0x02] - mark
                if back < 0:
                    back += R
                if x[0x12] <= back and back + x[0x12] <= LMAX:   # ends before the writer, and fits the ring
                    swap = 1
                    x[0x3b] = mark
        if j == 0 and not swap:                         # the live unit: the dry plays while the ring captures it
            x[0x56] = 1
            x[0x1f] = s24(-RELEASE)
            x[0x03] = 1
            return
        x[0x56] = 0
        if j >= 1:
            if x[0x03]:                                 # the capture is what the writer recorded since the start
                got = x[0x02] - x[0x14]
                if got < 0:
                    got += R
                x[0x15] = min(got, x[0x12])
            x[0x03] = 0                                 # frozen until the event ends
        else:
            x[0x15] = x[0x12]
        src = x[0x3b] if swap else x[0x14]
        src = x[0x00] + src
        if src - x[0x00] >= R:
            src -= R
        x[0x3b] = src
        # the cards
        hp = self.unit_hash(j, 2)
        amount = abs(x[0x32] - 64) << 1
        rate = 0x200000
        if j >= 1 and self.c7(hp) < amount:
            pick = (hp >> 7) & 1
            rate = (RATE_UP if x[0x32] > 64 else RATE_DOWN)[pick]
        hr = self.unit_hash(j, 3)
        rev = j >= 1 and self.c7(hr) < x[0x33]
        if rev:
            rate = s24(-rate)
            x[0x17] = x[0x15] - 1
        else:
            x[0x17] = 0
        x[0x18] = 0
        x[0x16] = rate
        famount = abs(x[0x34] - 64)
        rung = min(15, j * (famount >> 3))
        if x[0x34] < 64:                                # low-pass, closing a few rungs a repeat
            x[0x1a] = GTAB[15 - rung]
            x[0x1b], x[0x1c] = 0, FULL
        elif x[0x34] > 64:                              # high-pass, rising a few rungs a repeat
            x[0x1a] = GTAB[rung]
            x[0x1b], x[0x1c] = FULL, s24(-FULL)
        else:
            x[0x1a] = FULL
            x[0x1b], x[0x1c] = FULL, 0
        x[0x1d] = self.ring[(src - x[0x00] + x[0x17]) % R]    # the filter starts at the first sample: no thump
        # the gate: GATE's share of the unit, or the source at its rate, less the release; at least 32
        hg = self.unit_hash(j, 4)
        gate = x[0x2e]
        if self.c7(hg) < (x[0x31] >> 1):
            gate >>= 1
        g = hi(mpy(x[0x12], min(FULL, (gate + 1) << 16)))
        avail = div(x[0x15] << 22, abs(rate))
        rel = min(g, avail) - 64
        if rel < 32:
            rel = 32
        x[0x19] = rel
        x[0x1f] = ATTACK
        x[0x21] = ATTACK

    def end_event(self):
        x = self.x
        x[0x0f] = 0
        x[0x56] = 0
        x[0x22] = 0
        x[0x1f] = s24(-RELEASE)
        x[0x21] = s24(-RELEASE)
        x[0x03] = 1

    # -- a sample
    def sample(self, left, right, listen):
        x = self.x
        mono = s24((s24(left) + s24(right)) >> 1)
        self.ring[x[0x02]] = mono                       # a frozen writer rewrites its own next word
        if x[0x03]:
            x[0x02] += 1
            if x[0x02] >= R:
                x[0x02] = 0
        pk = abs(mono)
        if pk > x[0x0d]:
            x[0x0d] = pk
        if listen:
            return left, right                          # LISTEN: nothing plays
        # the read head
        pos = (x[0x17] << 24) | x[0x18]
        pos = w56(pos + (s24(x[0x16]) << 3))
        x[0x17] = s24(pos >> 24)
        x[0x18] = pos & 0xffffff
        idx = (x[0x3b] - x[0x00] + x[0x17]) % R
        s0 = self.ring[idx]
        s1 = self.ring[(idx + 1) % R]
        frac = x[0x18] >> 1
        w = lim(mac(ld(s0), lim(ld(s1) - ld(s0)), frac))
        # the one-pole, and its blend
        e = lim(ld(w) - ld(x[0x1d]))
        x[0x1d] = lim(ld(x[0x1d]) + mpy(e, x[0x1a]))
        y = lim(mac(mpy(w, x[0x1b]), x[0x1d], x[0x1c]))
        # the envelopes
        x[0x1e] = ramp(x[0x1e], x[0x1f])
        x[0x20] = ramp(x[0x20], x[0x21])
        yg = lim(mpy(y, x[0x1e]))
        mm = lim(mpy(x[0x20], x[0x2f]))
        ol = lim(mac(ld(left), lim(ld(yg) - ld(left)), mm))
        orr = lim(mac(ld(right), lim(ld(yg) - ld(right)), mm))
        return ol, orr


# ---- the harness's view -----------------------------------------------------

def pblock(values, raw=None):
    """The parameter block dsp_host writes for a row of twelve 0-127 values, plus raw words (tempo, the trig)."""
    p = {i: (values[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((values[6 + 2 * w] & 0x7f) << 16) | ((values[7 + 2 * w] & 0x7f) << 8)
    if raw:
        p.update(raw)
    return p


def render(left, right, rows, split=0, raw=None, base=0x4000, frames=16, stream=False):
    """What dsp_host renders: rows {block: knobs} from that block on, a trig split every block, raw words every call.
    stream: the gate's lane, whose in-block is the block's first left input word: its bit 0 is the transport's
    stopped flag (no split, so the one call reads the block as the host wrote it)."""
    model = Model(base)
    n = len(left)
    outl, outr = [], []
    knobs = None
    for b in range((n + frames - 1) // frames):
        if b in rows:
            knobs = rows[b]
        p = pblock(knobs, raw)
        lb, rb = left[b * frames:(b + 1) * frames], right[b * frames:(b + 1) * frames]
        if split and split < frames:
            first = model.call(list(zip(lb[:split], rb[:split])), p, a=0)
            rest = model.call(list(zip(lb[split:], rb[split:])), p, a=1)
            out = first + rest
        else:
            out = model.call(list(zip(lb, rb)), p, a=1, stopped=(lb[0] & 1) if stream else None)
        outl += [o[0] for o in out]
        outr += [o[1] for o in out]
    return outl, outr
