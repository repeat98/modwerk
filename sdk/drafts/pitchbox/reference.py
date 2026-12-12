"""Pitchbox's reference, imported by gen_engine.py, verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). gen_engine.py writes engine.asm from the same constants.

The design is original and standard: a delay-line pitch shifter. The track goes, at half scale, into a stereo ring
in the FX2 slot's buffer; each voice reads it with two heads half a window apart whose delay sweeps at (1 - ratio)
a sample and wraps by the window. One head plays at a time, crossfading near the other's wrap; while a head is silent
it searches nearby offsets for the one whose waveform best matches the playing head (a waveform-matched splice), so
long notes warble less. A second voice at its own interval, optionally delayed, makes it a harmonizer. Each voice's
window follows its pitch within the mode, changing while one head plays alone so the playing head keeps its place.
GLID's upper half multiplies the ratio at each trig of the track and lets it fall back at a constant rate in octaves
(a swoop from above); MIX is a
crossfade; FDBK 127 crossfades the ring's writes from the input and the feedback to what the ring already holds, so
the ring keeps its last N frames as a loop the voices go on playing at their pitch (a frozen sound). No product's
code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

# The knobs in slot order. PTCH and INTV are stepped -12..+12 semitones (index 0-24); MODE is slot 6.
KNOBS = ("PTCH", "FINE", "INTV", "VOC2", "FDBK", "MIX", "MODE", "TONE", "WIDE", "GLID", "DTUN", "DLY2")
DEFAULTS = (24, 64, 19, 0, 0, 64, 0, 100, 0, 0, 0, 0)
DEAREST = (24, 127, 0, 127, 127, 127, 0, 127, 127, 127, 127, 127)   # no branch in the sample loop; FDBK 127 freezes, GLID 127 dives
MODE_SLOT = 6
MODE_NAMES = ("SMTH", "TIGHT", "GRIT")
SEMIS = tuple(("+" if i > 12 else "") + str(i - 12) for i in range(25))

N = 7680            # frames in the ring; a frame is L then R, so the ring is 2N words
GUARD = 2 * N       # frames 0-31 again after the ring (a head's older sample, the splice's reads past the end)
GUARDN = 32
DUMMY = GUARD + 2 * GUARDN  # the frame every other write's second copy goes to
R = DUMMY + 2       # the buffer words the effect claims
DMIN = 4            # the shortest delay a head reads at, in samples
CLEAR = 256         # ring words a call clears until it is clear (init clears none: a Part switch starts several at once)
QUIET = 0x40        # a call whose input was silent and whose wet stayed under this, unfrozen: the feedback and TONE clear


def q23(v):
    return max(-Q, min(Q - 1, round(v * Q))) & 0xffffff


def onepole(hz):
    return 1 - math.exp(-2 * math.pi * hz / FS)


# The modes. Each voice's window L (a power of two) follows its pitch within the mode: WINDOWS[mode] is (long, mid,
# up): small shifts (under 1.5 semitones either way: unison, FINE, DTUN) and big downward ones (-6.5 and down) the
# long window, the shifts between the mode's own middle one, big upward shifts (+6.5 and up) a shorter one (less
# flutter and latency). Measured in the model on 110 and 440 Hz tones: downward, the longer the window the purer
# (TIGHT -12 at 110 Hz: -9.7 dB of the energy off the note at 256, -1.4 at 1024, +0.8 at 2048: a lower pitch has longer
# periods, and the head moves at most half a sample a sample, so the long window splices least); upward, a half window
# flutters less (TIGHT +12: 0.037 against 0.053) but 256 samples breaks into a buzz (-40 dB), so GRIT stays at 512.
# The crossfade's steepness S / 64: S x (triangle - 1/2) + 1/2, limited, so one head plays alone except over 1/S of
# the window (GRIT's a hard switch).
WINDOWS = ((2048, 2048, 1024), (2048, 1024, 512), (1024, 512, 512))   # SMTH, TIGHT, GRIT
SHARP = (8, 8, 64)
SPLICE = ((256, 16), (128, 16), (128, 8))  # the splice's search: offsets +-K samples in steps; a head's delay carries K
T_SMALL, T_UP = (round(v / 24 * (1 << 23)) for v in (1.5, 6.5))   # in units of 2400 cents (x / 2)


def mode_words(L, s, k, st):
    """M = 2S / 128 (the crossfade's slope, then x128), C = (S - 1) / 4S (its offset); a window changes while one head
    plays alone with a margin of 1/64 either side of its full span (HWM, from the middle), and an upward voice's window
    doubles only once its head is past 2C (its delay then never reaches under DMIN while it can still be heard)."""
    c = (s - 1) / (4 * s)
    hw = 0.5 - (s + 1) / (4 * s)
    return (q23(2 * s / 128), k, st, q23(c), q23(hw - 1 / 64), q23(2 * c)) + tuple(L)


MODES = tuple(mode_words(L, s, k, st) for L, s, (k, st) in zip(WINDOWS, SHARP, SPLICE))
MODES = MODES + (MODES[0],)  # a MODE word of 3 (the drafts' ARP, removed) plays SMTH
QUARTER = 0x200000
P0 = 0x2e0000               # the phase MODE starts both voices at: head A alone, under 2C, so any window change can follow

# 0.5 x 2^(2 yh) for yh in [-0.534, 0.034], least squares, 4th order: 0.025 cents at worst.
EXP_C = (0.500001, 0.693081, 0.479029, 0.21314, 0.054793)
EXPQ = tuple(q23(c) for c in EXP_C)
K_SEMI = q23(2 / 3)         # (index / 128) x 2/3 x 8 = index / 24
K_FINE = q23(1 / 24)        # (FINE - 0.5) / 24: +-50 cents in units of 2400 cents
K_DTUN = q23(30 / 2400)     # DTUN: up to +-30 cents, voice 1 up, voice 2 down
FB_MAX = q23(0.75)         # x (1 - VOC2 / 2): the loop gain stays under 0.85 with both voices fed back
TONE_K0 = q23(onepole(1000))
TONE_KD = q23(onepole(18000) - onepole(1000))
HALF, ONE = 0x400000, 0x7fffff
DLY_K = q23(4410 * 256 / (1 << 21))   # DLY2: up to 100 ms, in samples x 256 (glided)
THETA16 = 16 * 0x00001c     # the drift's phase a full call: about 0.15 Hz (a cycle is 2^24)
DRIFT0, DRIFTA = q23(0.6), q23(0.4)   # DTUN's depth swings 0.2-1.0, voice 1 on a sine, voice 2 on a cosine
TOP = 2                     # MIX: m^2 + 2m below an LSB, so the dry's gain less one is -1 exactly at MIX 127
TRIG = 0x8000               # the track's frame word r6+$12: bit 15 in a frame that carries a trig, bits 0-3 its sample
# GLID's lower half, 1-63, glides pitch changes by g a call, g = (GL_C0 - GLID x GL_C1)^32 (five squarings): roughly
# log-spaced, a +12 jump 95 % of the way (in cents) in about 10 ms at 1, 180 ms at 32, 0.85 s at 48 and 4 s at 63 (g
# 2046/2^23 there: the slowest step stalls within 4096 LSB of its target, as 0.1.0's 1/4096 did). GLID 0: g = 1, at once.
GL_C0, GL_C1, GL_M = 0x772aee, 0x299635, 5
# GLID's upper half, 64-127, the dive: a trig starts the voices q times their pitch, q/4 = 2 GLID - 1/2 up to QMAX (q 2
# at 64, an octave above, to q 3.97 from 96 on, two octaves less an eighth of a semitone: q/4's limit is 1), and q falls by
# k a call, q' = q (1 - k), so the pitch falls a constant number of octaves a second, then lands exactly on 1 (QUARTER).
# k = (DV_C0 - GLID x DV_C1)^4 (two squarings), set at the trig: the fall takes about 40 ms at 64, 120 ms at 80,
# 340 ms at 96, 0.9 s at 112 and 3 s at 127.
QMAX = 0x7f0000
DV_C0, DV_C1, DV_M = 0x39d37f, 0x2b9f70, 2
# FDBK 127 freezes: F (0..1/2) moves 1/256 a full call (about 46 ms either way) and each ring write becomes
# H x what that frame already holds + (1/2 - F) x the input + FDBK's feedback x (1 - H), H = 2F (at most ONE), rounded
# (macr), so at F = 1/2 the ring holds its 7680 frames (174 ms) exactly, a loop crossfaded over the 46 ms it took to
# close, which the voices keep playing at their pitch. The loop is held at unison: 11 December 2026's freeze fed the
# shifted wet back at 0.999 instead, and a spiral that moves the pitch every pass has no steady state: downward it
# sank into DC (in the model, a drum loop at PTCH -12 became -15 dBFS of DC and -92 dBFS of sound within 1 s), upward
# it died at the top and left DC; on the unit (46665a4c) the wet went to the noise floor at -12 and +3 and released a
# burst when FDBK came down, while unison held. The model's "0.3 dB over 2 s" had measured that DC.
FSTEP = 0x008000


# ---- the fixed-point model -------------------------------------------------

# Written as single expressions (sign by xor and subtract, not branches or min/max): the tests render seconds of
# audio sample by sample, and these run millions of times.
_M56, _S56 = (1 << 56) - 1, 1 << 55


def s24(v):
    return ((v & 0xffffff) ^ 0x800000) - 0x800000


def w56(a):
    return ((a + _S56) & _M56) - _S56


def lim(a):
    a >>= 24
    return 0x7fffff if a > 0x7fffff else (-0x800000 if a < -0x800000 else a)


def hi(a):
    return (((a >> 24) & 0xffffff) ^ 0x800000) - 0x800000


def ld(x):
    return (((x & 0xffffff) ^ 0x800000) - 0x800000) << 24


def mac(a, x, y):
    return ((a + 2 * (((x & 0xffffff) ^ 0x800000) - 0x800000) * (((y & 0xffffff) ^ 0x800000) - 0x800000) + _S56) & _M56) - _S56


def mpy(x, y):
    return ((2 * (((x & 0xffffff) ^ 0x800000) - 0x800000) * (((y & 0xffffff) ^ 0x800000) - 0x800000) + _S56) & _M56) - _S56


def rnd(a):
    """The accumulator rounded to a1 as macr does: convergent (a tie, a0 = $800000, rounds to an even a1)."""
    low = a & 0xffffff
    a += 0x800000
    if low == 0x800000:
        a &= ~(1 << 24)
    return w56(a & ~0xffffff)


def run_add(v, step):
    return lim(ld(v) + ld(step))


def powered(c0, c1, glid, m):
    """(c0 - glid c1)^(2^m) by m squarings: GLID's glide step and the dive's fall, roughly exponential in GLID."""
    a = w56(ld(c0) - 2 * s24(glid) * s24(c1))
    for _ in range(m):
        v = lim(a)
        a = mpy(v, v)
    return lim(a)


def shift_word(xh):
    """The phase step's target s = (1 - 2^x) / 2 from xh = x / 2: 2^x from the polynomial, by halves."""
    f = HALF if s24(xh) >= 0 else 0
    yh = lim(ld(xh) - ld(f))
    a = EXPQ[4]
    for c in (EXPQ[3], EXPQ[2], EXPQ[1], EXPQ[0]):
        a = lim(mac(ld(c), a, yh))
    extra = lim(w56(mpy(a, f) << 1))
    return lim(ld(HALF) - ld(a) - ld(extra))


def wave(theta):
    """4 t (1 - |t|): a sine's shape from a phase in [-1, 1)."""
    return lim(w56(mpy(theta, lim(ld(ONE) - abs(ld(theta)))) << 2))


def crossfade(phi, m, c):
    """The head at phase phi's gain: 2S (tri/2 - (S - 1) / 4S), limited to 0..1 (S (tri - 1/2) + 1/2)."""
    u = lim(ld(HALF) - abs(ld(phi) - ld(HALF)) - ld(c))
    g = lim(w56(mpy(u, m) << 7))
    return 0 if g < 0 else g


# State, X:(r7+...): $00 the ring's base (Y), $01 live (an FX2-sized slot), $02 the write frame (it counts down, so
# older frames sit at higher addresses); $03 ring words still to clear (the first calls clear CLEAR each and pass the
# frames dry), $04 the next chunk's first word, $05 the last chunk's (it overlaps the one before). Runs (value, step a
# sample): $06/$07 the dry's gain less one (MIX's cut), $0f/$10 the wet's gain (MIX's D x the wet's level). $08 the
# dive's q/4 (QUARTER: no dive); $0b M (the crossfade's slope), $3f C (its offset); $0c TONE's k, $0d/$0e its states;
# $11 the wet's level (a MODE change's fade, a call); $12 the freeze F (0..1/2); $13 VOC2, $14 VOC2 x WIDE's gain; $15
# the feedback, $16 voice 1's right gain, $17 voice 2's left gain, $18 the call's input OR'd (nonzero: something came
# in), $19 its loudest wet; $1a-$1f scratch; $33 H, the freeze's hold (2F, at most ONE). Once a full call: $20 the mode in use (index << 16), $21 a change pending,
# $22 seeded, $24 the input's gain into the ring (1/2 - F), $25 GLID's step, $26 quiet, $27 the mode asked for; $34 a
# full call, $35 the last call was light; $28-$32 scratch; $36/$37 the
# guard's address and the dummy frame's; $38 K, $39 the search's step; $3d the drift's phase; $3e voice 2's base target
# (DMIN + K + DLY2), which +c of voice 2 slides to a sample a sample. The mode's windows: $09 long, $0a mid, $23 up; $3a HWM and $3b 2C (a window change's
# limits); $3c k, the dive's fall a call (q' = q (1 - k)); $62 voice 1's head B base; $63 the voice whose pitch the next full call
# works out (0 voice 1, 1 voice 2).
# Voice 1 at $40, voice 2 at $50: +0 phase, +1 its window L, +2 its step (s / 2), +3/+4 heads A/B's offsets, +5 the
# phase last call, +6 the head searching (0 none, 1 A, 2 B), +7 the next offset tried, +8 the best so far, +9 its
# mismatch, +a the write frame + DMIN + K + the voice's delay (a sample), +b the step's target, +c DMIN + K + the voice's
# delay, +d the step x Lr (a sample), +e L/2, +f the window its pitch asks for, +$20 Lr = 4 / L, +$21 the step's
# target before the dive.
RUNS = (0x0f, 0x06)
VOICES = (0x40, 0x50)
STATE = 0x72


class Model:
    def __init__(self):
        self.x = [0] * STATE
        self.x[0x36], self.x[0x37] = GUARD, DUMMY
        self.y = [0] * R
        self.x[0x01] = 1
        self.x[0x03], self.x[0x04], self.x[0x05] = R, 0, R - CLEAR

    def window(self, v, L):
        x = self.x
        x[v + 1], x[v + 14], x[v + 0x20] = L, L >> 1, (1 << 25) // L

    def mode(self, m):
        x = self.x
        x[0x20] = m << 16
        x[0x0b], x[0x38], x[0x39], x[0x3f], x[0x3a], x[0x3b], x[0x09], x[0x0a], x[0x23] = MODES[m]
        for v in VOICES:
            x[v + 3] = x[v + 4] = x[v + 6] = 0
            x[v] = x[v + 5] = P0
            x[v + 15] = x[0x0a]         # until the voice's next pitch asks again in this mode's windows
            self.window(v, x[0x0a])

    def wanted(self, xh):
        """The window a voice's pitch asks for (xh in units of 2400 cents, FINE and DTUN included, the dive not)."""
        x = self.x
        xs = s24(xh)
        if xs >= T_UP:
            return x[0x23]
        if xs <= -T_UP or abs(xs) < T_SMALL:
            return x[0x09]
        return x[0x0a]

    def call(self, frames, p, first=False, ends=None):
        """first: the dispatcher's first call of a frame split at a trig; ends: whether the call ends a 16-frame block (r0 + 2 n7
        a multiple of 32; by default every call but a first). Never the dispatcher's a register."""
        x = self.x
        if not x[0x01]:
            return list(frames)
        if x[0x03]:                     # the ring is cleared a chunk a call, the frames passing dry
            left = x[0x03] - CLEAR
            if left > 0:
                start, x[0x03], x[0x04] = x[0x04], left, x[0x04] + CLEAR
            else:
                start, x[0x03] = x[0x05], 0
            self.y[start:start + CLEAR] = [0] * CLEAR
            return list(frames)
        n = len(frames)
        # a full call ends a 16-frame block (an unsplit frame, or under a trig split the call that starts at the trig), is
        # the very first, or follows a light call; a call ending short of the block is light: it only plays, every target,
        # step and the splice as the last full call left them and the runs held, so the work is done about once a frame.
        # Never two light calls in a row: the unit's calls are mostly 8 frames, split anywhere (10 December 2026), and a
        # rule on the call's shape alone latched the knobs there
        if ends is None:
            ends = not first
        x[0x34] = 1 if (ends or x[0x22] == 0 or x[0x35]) else 0
        if not x[0x34]:
            x[0x35] = 1
            x[0x10] = x[0x07] = 0
            return [self.sample(l, r) for l, r in frames]
        x[0x35] = 0
        k = [p.get(i, 0) & 0x7fffff for i in range(6)]
        m = min((p.get(0xc, 0) & 0x7f0000) >> 16, 3)
        tone = (p.get(0xc, 0) & 0x00ff00) << 8
        wide = p.get(0xd, 0) & 0x7f0000
        glid = (p.get(0xd, 0) & 0x00ff00) << 8
        dtun = p.get(0xe, 0) & 0x7f0000
        dly = (p.get(0xe, 0) & 0x00ff00) << 8
        # the mode: at once on the first call; a change fades the wet out, swapping once it is nearly silent
        if x[0x22] == 0:
            self.mode(m)
            x[0x21] = 0
        elif x[0x21]:
            if x[0x11] < 0x1000:
                self.mode(m)
                x[0x21] = 0
        elif (m << 16) != x[0x20]:
            x[0x21] = 1
        x[0x3d] = (x[0x3d] + THETA16) & 0xffffff
        # each voice's pitch in units of 2400 cents (DTUN's drift: voice 1 on a sine, voice 2 on a cosine and the other
        # way), the window it asks for and its phase step's target s / 2 before the dive: both voices on the first
        # call, then one a full call in turn (voice 1, voice 2, ...), so a knob reaches its voice within two calls
        fine = lim(mpy(lim(ld(k[1]) - ld(HALF)), K_FINE))
        dt = lim(mpy(dtun, K_DTUN))
        both = x[0x22] == 0
        if both or x[0x63] == 0:
            self.pitch(0x40, k[0], x[0x3d], dt, fine)
        if both or x[0x63] == 1:
            self.pitch(0x50, k[2], (x[0x3d] + HALF) & 0xffffff, lim(-ld(dt)), fine)
        if not both:
            x[0x63] ^= 1
        # GLID: the lower half glides pitch changes (g a call, log-spaced by GLID; 0 at once); the upper half changes at
        # once, and a trig (in this full call: the frame's last) starts the dive
        if glid < HALF:
            g = powered(GL_C0, GL_C1, glid, GL_M)
            x[0x25] = ONE if glid == 0 else g
            x[0x08] = QUARTER
        else:
            x[0x25] = ONE
            if p.get(0x12, 0) & TRIG:
                x[0x3c] = powered(DV_C0, DV_C1, glid, DV_M)
                x[0x08] = min(lim(w56((ld(glid) << 1) - ld(HALF))), QMAX)
            else:
                qq = lim(w56(ld(x[0x08]) - 2 * s24(x[0x08]) * s24(x[0x3c])))
                x[0x08] = QUARTER if qq < QUARTER else qq
        for v in VOICES:                # the dive: the ratio times q, s' = 1/4 + q (s' - 1/4)
            if x[0x08] != QUARTER:
                d = lim(ld(x[v + 0x21]) - ld(QUARTER))
                x[v + 11] = lim(w56(mpy(d, x[0x08]) << 2) + ld(QUARTER)) & 0xffffff
            else:
                x[v + 11] = x[v + 0x21]
        # quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared; never while the
        # freeze holds anything (F above 0): silence in is what a drone is held through
        x[0x26] = 1 if (x[0x18] == 0 and x[0x19] < QUIET and x[0x12] == 0) else 0
        x[0x18] = x[0x19] = 0
        if x[0x26]:
            x[0x0d] = x[0x0e] = 0
        # FDBK: x 0.75 x (1 - VOC2 / 2); at 127 the freeze takes over by F: the input fades out of the ring, the
        # feedback by 1 - H, and the ring's own frames come in by H = 2F; no feedback when quiet or while a MODE change
        # is pending (whose fade lets the frozen sound go: F falls meanwhile, so the new mode records again)
        if k[4] >= 0x7f0000 and not x[0x21]:
            x[0x12] = min(x[0x12] + FSTEP, HALF)
        else:
            x[0x12] = max(x[0x12] - FSTEP, 0)
        x[0x24] = HALF - x[0x12]
        x[0x33] = min(x[0x12] << 1, ONE)
        v2h = lim(ld(ONE) - (ld(k[3]) >> 1))
        fb = lim(mpy(lim(mpy(k[4], FB_MAX)), v2h))
        if x[0x12]:
            fb = lim(ld(fb) - mpy(fb, x[0x33]))
        x[0x15] = 0 if (x[0x26] or x[0x21]) else fb
        x[0x0c] = lim(mpy(lim(mpy(tone, tone)), TONE_KD) + ld(TONE_K0))
        x[0x16] = x[0x17] = lim(ld(ONE) - ld(wide))
        x[0x13] = k[3]
        x[0x14] = lim(mpy(k[3], x[0x17]))
        # MIX: a crossfade, the wet's D = m (2 - m), the dry's K = 1 - m^2 kept as K - 1 (0 at MIX 0: the dry bit for
        # bit; -1 exactly at 127, which snaps m to 1: the wet alone); 64 gives each 3/4 (about 2.5 dB down)
        mm = ONE if k[5] >= 0x7f0000 else k[5]
        dw = lim(w56((ld(mm) << 1) - mpy(mm, mm)))
        cut = lim(-(mpy(mm, mm) + mpy(mm, TOP)))
        wl = 0 if x[0x21] else ONE
        dtgt = hi(w56(mpy(dly, DLY_K)) >> 2)
        x[0x3e] = DMIN + x[0x38] + (dtgt >> 8)              # voice 2's base, which its delay slides to
        if x[0x22] == 0:
            x[0x42], x[0x52] = x[0x4b], x[0x5b]
            x[0x11] = wl
            x[0x5c] = x[0x3e]
            x[0x22] = 1
        else:
            for v in VOICES:
                x[v + 2] = lim(mac(ld(x[v + 2]), lim(ld(x[v + 11]) - ld(x[v + 2])), x[0x25]))
            x[0x11] = lim(ld(x[0x11]) + (w56(ld(wl) - ld(x[0x11])) >> 4))
        mw = lim(mpy(dw, x[0x11]))
        x[0x10] = lim(w56(ld(mw) - ld(x[0x0f])) >> 4) & 0xffffff
        st = lim(w56(ld(cut) - ld(x[0x06])) >> 4)          # a call's glide, the cut landing exactly once under 16 LSB away
        if st == 0:
            x[0x06] = cut
        x[0x07] = st & 0xffffff
        x[0x4c] = DMIN + x[0x38]
        if not both:                    # the first call has nothing to splice yet
            for v in VOICES:
                self.search(v, 1)
        self.steps()
        return [self.sample(l, r) for l, r in frames]

    def pitch(self, v, kword, theta, dts, fine):
        x = self.x
        dtv = lim(mpy(dts, lim(ld(DRIFT0) + mpy(wave(theta), DRIFTA))))
        xh = lim(w56(mpy(kword, K_SEMI) << 3) - ld(HALF) + ld(fine) + ld(dtv))
        x[v + 15] = self.wanted(xh)
        x[v + 0x21] = (s24(shift_word(xh)) >> 1) & 0xffffff

    def steps(self):
        """Each voice's step x Lr a sample, rounded to 24 bits, and voice 1's heads' bases + offsets."""
        x = self.x
        for v in VOICES:
            x[v + 13] = hi(w56((1 << 23) + mpy(x[v + 2], x[v + 0x20]))) & 0xffffff

    def whole(self, phi, L):
        a = mpy(phi, L)
        return s24(a >> 24), (a & 0xffffff) >> 1

    def frame(self, d):
        """A frame's word: wrapped once (a later frame up to 32 on reads into the guard)."""
        return 2 * (d - N if d >= N else d)

    def rewindow(self, v):
        """While one head plays alone and the other is silent, the voice's window halves or doubles toward the one its
        pitch asks for: the phase keeps its high bits and its low bits move (doubled for a half window, halved for a
        double), so the playing head's fraction stays exact, its whole frames change by whole - whole' and its offset
        takes that; the silent head starts afresh (offset 0, its search from the start)."""
        x = self.x
        L, want = x[v + 1], x[v + 15]
        if want == L:
            return False
        pa = x[v]
        t = abs(pa - HALF)
        if t <= x[0x3a]:
            y_id, py = 1, pa
        elif t >= HALF - x[0x3a]:
            y_id, py = 2, (pa + HALF) & 0x7fffff
        else:
            return False
        oy = s24(x[v + 2 + y_id])
        if abs(oy) > x[0x38]:
            return False
        dbl = want > L
        if dbl and s24(x[v + 2]) < 0 and py > x[0x3b]:
            return False                # an upward voice doubles only once its head is past 2C
        lr = x[v + 0x20]
        if dbl:
            low = (lr >> 2) - 1
            pn = (pa & ~low & 0x7fffff) | ((pa & low) >> 1)
            ln = L << 1
        else:
            low = (lr >> 1) - 1
            pn = (pa & ~low & 0x7fffff) | ((pa << 1) & low)
            ln = L >> 1
        wa, wn = self.whole(pa, L)[0], self.whole(pn, ln)[0]
        if y_id == 2:
            wa, wn = wa ^ (L >> 1), wn ^ (ln >> 1)
        x[v + 2 + y_id] = (oy + wa - wn) & 0xffffff
        x[v + 5 - y_id] = 0             # the silent head: offset 0 (A is +3, B +4)
        x[v], x[v + 5] = pn, pn
        x[v + 6], x[v + 7], x[v + 9] = 3 - y_id, 0, ONE
        self.window(v, ln)
        return True

    def search(self, v, count):
        """A head silent since its wrap tries `count` more offsets against the playing head's waveform; a head
        wrapping starts from offset 0. Between them, the window may change (rewindow)."""
        x, y = self.x, self.y
        pa = x[v]
        pb = (pa + HALF) & 0x7fffff
        da = abs(s24(pa - x[v + 5]))
        db = abs(s24(pb - ((x[v + 5] + HALF) & 0x7fffff)))
        if da > HALF:
            x[v + 6], x[v + 7], x[v + 9], x[v + 3] = 1, 0, ONE, 0
        elif db > HALF:
            x[v + 6], x[v + 7], x[v + 9], x[v + 4] = 2, 0, ONE, 0
        x[v + 5] = pa
        if self.rewindow(v) or x[v + 6] == 0:
            return                      # a window change takes the call's candidate
        t = abs(pa - HALF)              # silent: A while |pa - 1/2| >= 1/2 - C, B while it is <= C
        if (t if x[v + 6] == 1 else HALF - t) < HALF - x[0x3f]:
            x[v + 6] = 0
            return
        L = x[v + 1]
        me, other = (pa, pb) if x[v + 6] == 1 else (pb, pa)
        oo = x[v + 4] if x[v + 6] == 1 else x[v + 3]
        wd = x[0x02] + x[v + 12]
        ao = self.frame(wd + self.whole(other, L)[0] + s24(oo))
        dc0 = wd + self.whole(me, L)[0]
        for _ in range(count):
            if s24(x[v + 7]) > x[0x38]:
                x[v + 6] = 0
                return
            ac = self.frame(dc0 + s24(x[v + 7]))
            a = 0
            for j in range(0, 64, 16):
                a = w56(a + abs(ld(y[ao + j]) - ld(y[ac + j])))
            score = lim(a)
            if score < x[v + 9]:
                x[v + 9], x[v + 8] = score, x[v + 7]
                x[v + 3 + x[v + 6] - 1] = x[v + 7]
            c = s24(x[v + 7])                                # outward from 0: 0, +st, -st, +2st, ...
            x[v + 7] = ((-c + x[0x39]) if c <= 0 else -c) & 0xffffff

    def head(self, v, phi, off, gain):
        """The frame wD + p L + off back and the one older, interpolated: four words in a row. Only a silent head
        (gain 0) may read before the ring (an upward voice's head after a doubling, until its wrap): it plays nothing."""
        x, y = self.x, self.y
        whole, frac = self.whole(phi, x[v + 1])
        at = self.frame(x[v + 10] + whole + s24(off))
        if gain:                        # an audible head reads a written frame, never the one being written or newer
            assert DMIN <= x[v + 12] + whole + s24(off) <= N - 2, (v, x[v + 12] + whole + s24(off), gain)
        if at < 0:
            assert gain == 0, (v, at, gain)
            return [0, 0]
        assert at + 4 <= R - 2, at
        l0, r0, l1, r1 = y[at:at + 4]
        return [lim(mac(ld(l0), lim(ld(l1) - ld(l0)), frac)), lim(mac(ld(r0), lim(ld(r1) - ld(r0)), frac))]

    def voice(self, v):
        x = self.x
        x[v] = (x[v] + x[v + 13]) & 0x7fffff
        x[v + 10] = x[0x02] + x[v + 12]
        pa = x[v]
        pb = (pa + HALF) & 0x7fffff
        ga = crossfade(pa, x[0x0b], x[0x3f])
        gb = lim(ld(ONE) - ld(ga))
        al, ar = self.head(v, pa, x[v + 3], ga)
        pl, pr = lim(mpy(al, ga)), lim(mpy(ar, ga))
        bl, br = self.head(v, pb, x[v + 4], gb)
        return lim(mac(ld(pl), bl, gb)), lim(mac(ld(pr), br, gb))

    def sample(self, left, right):
        x, y = self.x, self.y
        for r in RUNS:
            x[r] = run_add(x[r], x[r + 1])
        x[0x18] = (x[0x18] | left | right) & 0xffffff
        v1l, v1r = self.voice(0x40)
        d = x[0x3e] - x[0x5c]                                # voice 2's delay slides a sample a sample (no jump)
        x[0x5c] += 1 if d > 0 else (-1 if d < 0 else 0)
        v2l, v2r = self.voice(0x50)
        wl = lim(mac(ld(v1l), v2l, x[0x14]))
        wr = lim(mac(mpy(v1r, x[0x16]), v2r, x[0x13]))
        x[0x0d] = lim(mac(ld(x[0x0d]), lim(ld(wl) - ld(x[0x0d])), x[0x0c]))
        x[0x0e] = lim(mac(ld(x[0x0e]), lim(ld(wr) - ld(x[0x0e])), x[0x0c]))
        tl, tr = x[0x0d], x[0x0e]
        x[0x19] = max(x[0x19], lim(abs(ld(tl))), lim(abs(ld(tr))))
        w = x[0x02]
        hl, hr = y[2 * w], y[2 * w + 1]                         # what the frame holds: kept by H as it freezes
        fl = lim(rnd(mac(mac(mpy(left, x[0x24]), hl, x[0x33]), tl, x[0x15])))
        fr = lim(rnd(mac(mac(mpy(tr, x[0x15]), hr, x[0x33]), right, x[0x24])))
        y[2 * w], y[2 * w + 1] = fl, fr
        g = GUARD + 2 * w if w < GUARDN else DUMMY              # frames 0-31 again after the ring, else the dummy
        y[g], y[g + 1] = fl, fr
        x[0x02] = N - 1 if w == 0 else w - 1
        mw, cut = x[0x0f], x[0x06]                              # the wet (x2) x D x level + the dry + the dry x (K - 1)
        return (lim(w56(mpy(tl, mw) + mpy(tl, mw) + ld(left) + mpy(left, cut))),
                lim(w56(mpy(right, cut) + ld(right) + mpy(tr, mw) + mpy(tr, mw))))

def pblock(values, raw=None):
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, live=True, raws=None):
    """raws: {block: {offset: word}} written for that block only (a trig's frame word, say)."""
    m = Model()
    m.x[0x01] = 1 if live else 0
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        rw = dict(raw or {})
        rw.update((raws or {}).get(blk, {}))
        p = pblock(cur, rw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        at = 0
        for k, part in enumerate([fr[:split], fr[split:]] if split else [fr]):
            if not part:
                continue
            at += len(part)
            ends = at % 16 == 0       # where the call's frames end in the dispatcher's buffer: r0 + 2 n7
            for l, r in m.call(part, p, first=bool(split) and k == 0, ends=ends):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
