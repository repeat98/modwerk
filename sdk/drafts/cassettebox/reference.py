"""Cassettebox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). The design is original: an '80s cassette deck on an insert. The track goes
onto a short tape (a ring in the slot's buffer) and is played back through a moving head: slow drift and fast
flutter bend the speed, the tape saturates, the playback rolls off the top and lifts a bump in the lows, hiss and
crackle ride on it, and dropouts and glitches come and go. DECK picks the machine (STUDIO, HOME, POCKET); AGE
wears the tape while it plays, as a loop recorded over again and again. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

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


# ---- the tape --------------------------------------------------------------

RING = 1024             # the ring: Y words at the slot's base (every FX1 base is 1024-aligned), modulo $3ff
OFFS = (0, 512)         # left's and right's lines: 512 samples each
D0 = 256                # the tape's centre delay: the dry is read here too, so MIX never combs (5.8 ms)
DMIN, DMAX = 2 << 12, 509 << 12   # the head's delay, Q11.12 samples
DRY_N5 = -D0            # n5 for the dry read (left; right adds 512)

# DECK: STUDIO, HOME, POCKET, VHS (an aged videotape's linear audio: narrow, slow and deep warble, hissy)
DECKS = ("STUDIO", "HOME", "POCKET", "VHS")
WOWD = tuple(round(s * 4096) for s in (16, 32, 48, 44))   # drift's swing at DRFT 127, Q11.12 samples (wear doubles it)
FLTD = tuple(round(s * 4096) for s in (3, 6, 12, 5))      # flutter's swing at FLUT 127 (wear doubles it)
WOWR = tuple(round(f * 16 / FS * Q) for f in (0.55, 0.85, 1.3, 0.35))   # drift's cycle a call (Q23)
FLTR = tuple(round(f * 16 / FS * Q) for f in (9.0, 7.0, 11.0, 4.5))    # flutter's
DRVB = (0x200000, 0x2a0000, 0x3a0000, 0x2c0000)   # the drive at DRIV 0, x 4 (1, 1.31, 1.81, 1.38)
DRVR = 0x3c0000                          # what DRIV 127 adds (x 4: +1.88)
HISSB = tuple(round(10 ** (db / 20) * Q) for db in (-64, -55, -46, -50))   # hiss at HISS 127 (softened: two noise words averaged)
HFC = tuple(round((1 - math.exp(-2 * math.pi * fc / FS)) * Q) for fc in (15000, 8500, 4200, 6000))   # playback's top
BUMP = (0x2ccccd, 0x200000, 0x000000, -0x5ccccd)   # the head bump's level (0.35, 0.25, none; VHS cuts the lows, -0.725)
CBUMP = round((1 - math.exp(-2 * math.pi * 110 / FS)) * Q)   # the bump's corner, 110 Hz

THIRD = 0x2aaaab        # the cubic's 1/3
TONE_K = 0x600000       # TONE 127 leaves 0.25 of the playback's corner coefficient
WEAR_HF = 0x4ccccd      # full wear leaves 0.4 of it
WEAR_DRV = 0x140000     # full wear adds this to the drive (x 4: +0.63)
GAPP, DUSTP, GLP = 0x008000, 0x010000, 0x004000   # each event's chance a call at its knob's 127 (fresh tape), by the knob squared
GAP_LEN, GAP_RANGE = 441, 7938          # a dropout: 10 to 190 ms
GAP_DEPTH = 0x600000    # it dips to between 1 and 0.25
CLICK = 0x0c0000        # crackle's loudest pop (before playback's low-pass softens it)
CDECAY = 0x4ccccd       # a click falls to 0.6 a sample
HICCUP = 48 << 12       # a speed hiccup's largest swoop, Q11.12 samples (the head glides to it)
GL_DECAY = 0x6ccccd     # its target settles at 0.85 a call; the head follows a 16th of the way (peaking near a quarter of HICCUP)
CONTACT = 0x0ccccd      # a lost head contact leaves 0.1, reached quickly (its glide 8 times a dropout's)
WIDE_PH = 0x200000      # WIDE 127 puts the right channel's drift a quarter cycle and its flutter half a cycle away
AZ = 3 << 12            # and its head 3 samples late (misaligned azimuth)
LCG_A, LCG_C = 1664525, 0x6ef35f
WEAR_BASE = ((0x24, 16 << 16), (0x25, 24 << 16), (0x29, 20 << 16), (0x2a, 10 << 16))   # what full wear adds to
#   HISS, GAPS, DUST and GLCH on its own (a worn tape hisses, drops out, crackles and glitches even from 0)
HFSAT = 0x600000        # loud highs dull out: at full level and DRIV 127 the top's coefficient falls to 0.25
BREATH, BREATH_R = 0x2ccccd, 0x533333   # the hiss breathes with the level: 0.35 in silence, whole at full level
STEPMAX = 246           # the head's step a sample at most, Q11.12 (6 % speed): a sudden knob change glides
AGE_MIN = 16 << 16      # wear's speed is AGE + 16: AGE 1 reaches half wear in about 6 minutes, AGE 127 in about 43 s
THR = round(0.9 * 16 / FS * Q)   # the pinch roller turns about 0.9 times a second
TH_S, TH_SW = 12 << 12, 8 << 12  # its speed bump at FLUT 127 (x g), and what full wear adds, Q11.12 samples
TH_L, TH_LW = 0x07ae14, 0x0a3d71 # its level dip at FLUT 127 (x g, 0.06), and what full wear adds (0.08)
WEAR_LVL = 0x266666     # full wear leaves the tape 0.7 as loud (-3 dB)
WEAR_BUMP = 0x266666    # and its head bump 0.3 lower (thinner lows)
WARM_B, WARM_R = 0x07ae14, 0x11eb85   # the tape's even harmonic: k a^2 added to the cubic, k 0.06 at DRIV 0 to 0.2 at 127
DC_SHIFT = 11           # and the offset it makes, followed at about 3.4 Hz (a 2048th of the way a sample) and taken off
HPR = round(0.05 * 16 / FS * Q)  # uneven heads: the right head's wear wanders on a 20 s cycle
IMB0, IMBW = 0x200000, 0x19999a  # full wear dulls its top by 0.25, wandering 0.2 either way
LVL_IMB = 0x266666      # and lowers its level by 0.3 of that
CREASEP = 0x004000      # a crease's chance a call at GAPS 127 (fresh tape), by GAPS squared
CR_LEN, CR_RANGE = 3087, 2646    # it crosses the head in 70 to 130 ms
CR_HF = 0x666666        # each call while it passes, the top flickers down to between 1 and 0.2
CR_D = 0x1800           # and the head jitters up to 1.5 samples (the step clamp turns it into a crinkle)
SNAP = 64               # a filter state or click this close to zero is zero (once a call)
LFSR_TAPS = 0xe10000       # x^24 + x^23 + x^22 + x^17 + 1, maximal: period 2^24 - 1
SEED = 0x2b1d5f

KNOBS = ("DRFT", "FLUT", "DRIV", "HISS", "GAPS", "MIX", "DECK", "WIDE", "DUST", "GLCH", "TONE", "AGE")
DEFAULTS = (32, 24, 32, 16, 0, 127, 1, 32, 0, 0, 0, 0)
DEAREST = (127, 127, 127, 127, 127, 96, 2, 127, 127, 127, 64, 127)
DECK_SLOT = 6


def sine(ph):
    """A sine from a phase (Q23 cycles): the triangle t in [-1, 1], then 1.5 t - 0.5 t^3."""
    ph &= 0x7fffff
    if ph < 0x400000:
        t = lim(w56(ld(ph - 0x200000) << 2))          # -1 .. 1 over the first half
    else:
        t = lim(w56(ld(0x600000 - ph) << 2))          # 1 .. -1 over the second
    t3 = lim(mpy(lim(mpy(t, t)), t))
    return lim(ld(t) + mpy(t, 0x400000) - mpy(t3, 0x400000))


def tri(ph):
    """A triangle from a phase, -1 .. 1."""
    ph &= 0x7fffff
    if ph < 0x400000:
        return lim(w56(ld(ph - 0x200000) << 2))
    return lim(w56(ld(0x600000 - ph) << 2))


class Model:
    """One instance: the ring and the r7 block. call(frames, p) runs one block on [(left, right)] with the parameter
    block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000):
        self.x = [0] * 0x71
        self.ring = [0] * RING
        x = self.x
        x[0x00] = base
        x[0x02] = 0                     # the write index (r5 - base)
        x[0x03] = s24(0x5a3c1f ^ base)  # the hiss generator and the LFSR, each instance its own (by its buffer's base)
        x[0x05] = s24(SEED ^ base)
        x[0x06] = x[0x07] = D0 << 12
        x[0x12] = 0
        x[0x14] = x[0x1e] = x[0x20] = 0x7fffff
        x[0x16] = 0

    def rand(self):
        x = self.x
        v = x[0x05] & 0xffffff
        carry = v & 1
        v >>= 1
        if carry:
            v ^= LFSR_TAPS
        x[0x05] = s24(v)
        return v & 0x7fffff

    def srand(self):
        """A random word, -1 .. 1."""
        return lim(w56((ld(self.rand()) - ld(0x400000)) << 1))

    def call(self, frames, p):
        x = self.x
        n = len(frames)
        # ---- knobs: page 1 r6+0..5 (v << 16), page 2 packed two to a word
        k = [p.get(i, 0) & 0x7f0000 for i in range(6)]
        x[0x21], x[0x22], x[0x23], x[0x24], x[0x25] = k[0], k[1], k[2], k[3], k[4]
        m = k[5]
        x[0x26] = 0x7fffff if m >= 0x7f0000 else m
        x[0x27] = min((p.get(0xc, 0) & 0x7f0000) >> 16, 3)          # DECK
        x[0x28] = (p.get(0xc, 0) & 0x00ff00) << 8                    # WIDE
        x[0x29] = p.get(0xd, 0) & 0x7f0000                           # DUST
        x[0x2a] = (p.get(0xd, 0) & 0x00ff00) << 8                    # GLCH
        x[0x2b] = p.get(0xe, 0) & 0x7f0000                           # TONE
        x[0x2c] = (p.get(0xe, 0) & 0x00ff00) << 8                    # AGE
        deck = x[0x27]
        # ---- wear: AGE 0 keeps the tape fresh; above, it wears (AGE + 16) << 6 a call (48-bit)
        if x[0x2c] == 0:
            x[0x04] = x[0x64] = 0
        else:
            wv = (x[0x04] << 24 | (x[0x64] & 0xffffff)) + ((x[0x2c] + AGE_MIN) << 6)
            if wv > 0x7fffff << 24:
                wv = 0x7fffff << 24
            x[0x04], x[0x64] = wv >> 24, wv & 0xffffff
        wear = x[0x04]
        for kw, base in WEAR_BASE:                                # wear's own share of the artifacts
            x[kw] = lim(ld(x[kw]) + mpy(wear, base))
        # g (Q22): with AGE 0 the knobs apply at once (1); above, a fresh tape starts clean and each artifact grows
        # with wear (2 wear), reaching its knob at half wear and twice it worn out
        x[0x01] = 0x400000 if x[0x2c] == 0 else wear
        more = lambda v: lim(w56(mpy(v, x[0x01]) << 1))          # v g
        # the level: the call's loudest left input (halved, $60) into a follower ($61), quick up and slow down
        p2 = lim(w56(ld(x[0x60]) << 1))
        x[0x61] = hi(((ld(p2) - ld(x[0x61])) >> (2 if p2 > x[0x61] else 6)) + ld(x[0x61]))
        x[0x60] = 0
        env = x[0x61]
        # ---- the pinch roller: once a turn a short bump (an eighth of the turn) in speed and level, from FLUT (x g)
        # and wear; the level ($63) also sags with wear
        x[0x62] = (x[0x62] + ((THR * n) >> 4)) & 0x7fffff
        pulse = max(0, lim(w56((ld(tri(x[0x62])) - ld(0x600000)) << 2)))
        amt_s = lim(ld(more(lim(mpy(x[0x22], TH_S)))) + mpy(wear, TH_SW))
        sp = lim(mpy(pulse, amt_s))
        amt_l = lim(ld(more(lim(mpy(x[0x22], TH_L)))) + mpy(wear, TH_LW))
        x[0x63] = lim(ld(0x7fffff) - mpy(pulse, amt_l) - mpy(wear, WEAR_LVL))
        # ---- the deck's figures this call
        drv = lim(ld(DRVB[deck]) + mpy(x[0x23], DRVR) + mpy(wear, WEAR_DRV))
        x[0x70] = lim(mpy(x[0x23], WARM_R) + ld(WARM_B))         # the even harmonic's k
        hiss = more(lim(mpy(x[0x24], HISSB[deck])))
        tonef = lim(ld(0x7fffff) - mpy(more(x[0x2b]), TONE_K))
        wearf = lim(ld(0x7fffff) - mpy(wear, WEAR_HF))
        # a dropout muffles before it dips and comes back bright last: the top follows its gain (without the level's
        # sag) squared
        f = lim(ld(x[0x14]) + ld(0x7fffff) - ld(x[0x63]))
        chf = lim(mpy(lim(mpy(lim(mpy(lim(mpy(HFC[deck], tonef)), wearf)), f)), f))
        chf = lim(mpy(chf, lim(ld(0x7fffff) - mpy(env, lim(mpy(x[0x23], HFSAT))))))   # loud highs dull out
        # uneven heads: as the tape wears the right head dulls and quietens, wandering on a slow cycle ($69)
        x[0x69] = (x[0x69] + ((HPR * n) >> 4)) & 0x7fffff
        dull = lim(mpy(lim(mpy(tri(x[0x69]), IMBW) + ld(IMB0)), wear))
        chf_r = lim(ld(chf) - mpy(chf, dull))                     # exactly the left's on a fresh tape
        x[0x6f] = lim(mpy(dull, LVL_IMB))                         # what the right head's level loses
        hiss = lim(mpy(hiss, lim(ld(BREATH) + mpy(env, BREATH_R))))                  # the hiss breathes
        x[0x1a], x[0x66] = chf, chf_r
        x[0x1a], x[0x1b], x[0x1c] = chf, lim(ld(BUMP[deck]) - mpy(wear, WEAR_BUMP)), hiss
        wowd = more(lim(mpy(x[0x21], WOWD[deck])))
        fltd = more(lim(mpy(x[0x22], FLTD[deck])))
        # ---- nine random words a call, always in this order
        r_dl, r_dr, r_gap, r_glen, r_gdep, r_dust, r_damp, r_gl, r_gp = (self.rand() for _ in range(9))
        r_c = self.rand()                                           # a crease's chance; its flicker, jitter and length
        r_cf, r_cj, r_clen = r_damp, r_gdep, r_glen                 # share words only rare events read
        # ---- the speed: drift (a slow sine and a wandering random), flutter, a hiccup; WIDE parts the channels
        x[0x0a] = (x[0x0a] + ((WOWR[deck] * n) >> 4)) & 0x7fffff   # by the call's length: a split doesn't speed it
        x[0x0b] = (x[0x0b] + ((FLTR[deck] * n) >> 4)) & 0x7fffff
        x[0x0c] = hi(((ld(lim(w56((ld(r_dl) - ld(0x400000)) << 1))) - ld(x[0x0c])) >> 8) + ld(x[0x0c]))
        x[0x0d] = hi(((ld(lim(w56((ld(r_dr) - ld(0x400000)) << 1))) - ld(x[0x0d])) >> 8) + ld(x[0x0d]))
        wide = x[0x28]
        off = mpy(wide, WIDE_PH) >> 24
        drift_r = lim(ld(x[0x0c]) + mpy(lim(ld(x[0x0d]) - ld(x[0x0c])), wide))
        x[0x1f] = hi(((ld(x[0x67]) - ld(x[0x1f])) >> 4) + ld(x[0x1f]))
        x[0x67] = lim(mpy(x[0x67], GL_DECAY))
        hs = lim(ld(x[0x1f]) + ld(sp))                              # the hiccup and the pinch roller's bump
        if x[0x6a] > 0:                                             # a crease passing: the top flickers, the head jitters
            flick = lim(ld(0x7fffff) - mpy(r_cf, CR_HF))
            x[0x1a] = lim(mpy(x[0x1a], flick))
            x[0x66] = lim(mpy(x[0x66], flick))
            hs = lim(mpy(lim(w56((ld(r_cj) - ld(0x400000)) << 1)), CR_D) + ld(hs))
        for ch, (dw, ds, dr, wph, fph, az) in enumerate((
                (0x06, 0x08, x[0x0c], x[0x0a], x[0x0b], 0),
                (0x07, 0x09, drift_r, x[0x0a] + off, x[0x0b] + 2 * off, lim(mpy(wide, AZ))))):
            a = ld(D0 << 12) + mpy(wowd, sine(wph)) + mpy(lim(w56(ld(wowd) >> 1)), dr) + mpy(fltd, tri(fph))
            a = a + ld(hs) + ld(az)
            t = lim(a)
            t = max(DMIN, min(DMAX, t))
            x[ds] = max(-STEPMAX, min(STEPMAX, lim(w56((ld(t) - ld(x[dw])) >> 4))))   # the head never lurches
        # ---- events: a dropout (GAPS), a glitch (GLCH: a hiccup or a lost contact), a click (DUST)
        if x[0x1d] > 0:
            x[0x1d] -= n
            if x[0x1d] <= 0:
                x[0x1d] = 0
                x[0x1e] = 0x7fffff
        elif r_gap - more(lim(mpy(lim(mpy(x[0x25], x[0x25])), GAPP))) < 0:
            x[0x1d] = GAP_LEN + hi(mpy(r_glen, GAP_RANGE))
            x[0x1e] = lim(ld(0x7fffff) - mpy(r_gdep, GAP_DEPTH))
        if r_gl - more(lim(mpy(lim(mpy(x[0x2a], x[0x2a])), GLP))) < 0:
            if r_gp & 0x400000:
                x[0x67] = lim(mpy(lim(w56((ld(r_gp) - ld(0x600000)) << 2)), HICCUP))
            elif x[0x1d] == 0:
                x[0x1d] = GAP_LEN + hi(mpy(r_gp, 882))
                x[0x1e] = CONTACT
        if r_dust - more(lim(mpy(lim(mpy(x[0x29], x[0x29])), DUSTP))) < 0:
            x[0x18] = lim(mpy(lim(w56((ld(r_damp) - ld(0x400000)) << 1)), lim(mpy(x[0x29], CLICK))))
        if x[0x6a] > 0:                                             # a crease (GAPS): one passing counts down, else one may start
            x[0x6a] -= n
            if x[0x6a] <= 0:
                x[0x6a] = 0
        elif r_c - more(lim(mpy(lim(mpy(x[0x25], x[0x25])), CREASEP))) < 0:
            x[0x6a] = CR_LEN + hi(mpy(r_clen, CR_RANGE))
        # ---- the runs: each knob's gain walks a 16th of the way a sample (none snaps but at the first call)
        if x[0x65] == 0:
            x[0x12], x[0x16] = drv, x[0x26]
            x[0x65] = 1
        x[0x13] = lim(w56((ld(drv) - ld(x[0x12])) >> 4))
        tgt = lim(mpy(x[0x1e], x[0x63]))                            # the dropout's gain x the level
        sh = 6 if x[0x1e] == CONTACT else 9
        x[0x15] = lim(w56((ld(tgt) - ld(x[0x14])) >> sh))
        tgt_r = lim(ld(tgt) - mpy(tgt, x[0x6f]))                    # the right head's own level
        x[0x68] = lim(w56((ld(tgt_r) - ld(x[0x20])) >> sh))
        x[0x17] = lim(w56((ld(x[0x26]) - ld(x[0x16])) >> 4))
        # truncating one-poles and the click's decay can stick a few LSB off zero: within SNAP (-102 dBFS) they are zero
        for wd in (0x0e, 0x0f, 0x10, 0x11, 0x18):
            if abs(x[wd]) <= SNAP:
                x[wd] = 0
        return [self.sample(l, r) for l, r in frames]

    def sample(self, left, right):
        x, ring = self.x, self.ring
        v1 = s24(((s24(x[0x03]) * LCG_A) & 0xffffff) + LCG_C)      # two LCG steps: left's word, then right's
        x[0x03] = s24(((v1 * LCG_A) & 0xffffff) + LCG_C)
        nl, nr = v1, x[0x03]
        noise = (hi((ld(nl) + ld(x[0x19])) >> 1), hi((ld(nr) + ld(x[0x2f])) >> 1))   # softened: each word with the last
        x[0x19], x[0x2f] = nl, nr
        x[0x12] = lim(ld(x[0x12]) + ld(x[0x13]))
        x[0x14] = lim(ld(x[0x14]) + ld(x[0x15]))
        x[0x16] = lim(ld(x[0x16]) + ld(x[0x17]))
        x[0x20] = lim(ld(x[0x20]) + ld(x[0x68]))
        x[0x18] = lim(mpy(x[0x18], CDECAY))
        p = x[0x02]
        out = []
        x[0x60] = max(x[0x60], abs(left) >> 1, abs(right) >> 1)   # the level follower's peak (halved: abs(-1) fits)
        for ch, inp in enumerate((left, right)):
            o = OFFS[ch]
            ring[(p + o) % RING] = inp
            dry = ring[(p + o - D0) % RING]
            d = lim(ld(x[0x06 + ch]) + ld(x[0x08 + ch]))
            x[0x06 + ch] = d
            i, f = d >> 12, (d & 0xfff) << 11
            y0, y1 = ring[(p + o - i) % RING], ring[(p + o - i - 1) % RING]
            w = hi(mpy(lim(ld(y1) - ld(y0)), f) + ld(y0))
            a = lim(w56(mpy(w, x[0x12]) << 2))                       # the drive, x 4
            a2 = lim(mpy(a, a))
            w = mpy(x[0x70], a2)                                      # the even harmonic, k a^2
            z = x[0x2d + ch]
            x[0x2d + ch] = hi(w56((w - ld(z)) >> DC_SHIFT) + ld(z))  # its offset, followed at about 3.4 Hz
            s = lim(ld(a) + w - ld(z) - mpy(lim(mpy(a2, a)), THIRD))  # the tape's cubic, the even harmonic less its offset
            s = lim(ld(s) + mpy(noise[ch], x[0x1c]) + ld(x[0x18]))    # hiss and crackle, on the tape
            lp = 0x0e + ch
            x[lp] = hi(mpy(lim(ld(s) - ld(x[lp])), x[0x66 if ch else 0x1a]) + ld(x[lp]))   # playback's top
            bp = 0x10 + ch
            x[bp] = hi(mpy(lim(ld(x[lp]) - ld(x[bp])), CBUMP) + ld(x[bp]))  # the head bump
            t = lim(ld(x[lp]) + mpy(x[bp], x[0x1b]))
            t = lim(mpy(t, x[0x20 if ch else 0x14]))                  # dropouts (the right head its own level)
            out.append(lim(ld(dry) + mpy(lim(ld(t) - ld(dry)), x[0x16])))
        x[0x02] = (p + 1) % RING
        return tuple(out)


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
