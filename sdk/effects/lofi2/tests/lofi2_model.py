# SPDX-License-Identifier: MIT
"""LOFI2's reference model, in floats, for two devices.

LOFI2 was designed and written by Bryan T (https://github.com/bryantysinger) and contributed to octabam
(Copyright (c) 2026 Sam Banks, MIT); see sdk/octatrack/modules/lofi2/LICENSE. The Octatrack module has no
Python model of its sound: its definition is lofi2.asm plus the formulas in manifest.py. This file writes
that definition down once, as arithmetic, in two flavours:

  Lofi2("ot")   the Octatrack module: 44.1 kHz, 16-sample blocks, its own tables as manifest.py makes them
                (rounded to its 24-bit words), its Hilbert words and carrier step words, its glide and duck
                rates, MIX = k/128, and the 24-bit store's limit (every stored value within +-1). A behavioural
                transcription of lofi2.asm in double precision, not a bit-exact DSP56300 model: the
                accumulator's rounding, the shelf's error feedback and the residue they leave are not modelled.
  Lofi2("dt2")  the Digitakt II port: 48 kHz, 32-sample blocks, every time and frequency carried over in Hz
                and seconds (tables recomputed at 48 kHz), MIX = k/127 (127 fully wet), no limit on the output.
                src/fx_lofi2.c is this flavour in single precision, in the same order. The carrier and SRR run
                on integer phases there and here, so the two agree on every latch and every carrier sample;
                the per-block decode is computed in single precision here too (f32) so that the integer steps
                agree exactly. Per-sample float arithmetic is double here.

Parameters: a row of 16 ints as the DT2 base passes them, value = knob << 8 (bits 7-0: an LFO's fraction).
Slots: 0 FREQ, 1 MIX, 2 FDBK/GAIN, 3 SRR, 4 BRR, 5 LPF, 6 RNGE (2 zones), 8 MODE (3 zones), 10 AMPH.
"""
import math
import struct

FREQ, MIX, FDBK, SRR, BRR, LPF, RNGE, MODE, AMPH = 0, 1, 2, 3, 4, 5, 6, 8, 10
DEFAULTS = {FREQ: 0, MIX: 0, FDBK: 0, SRR: 0, BRR: 0, LPF: 127, RNGE: 64, MODE: 0, AMPH: 64}

# Olli Niemitalo's 90-degree allpass pairs (the a's); each section's coefficient is a^2.
HILBERT_A = (0.6923877778065, 0.9360654322959, 0.9882295226860, 0.9987488452737)
HILBERT_B = (0.4021921162426, 0.8561710882420, 0.9722909545651, 0.9952884791278)
# lofi2.asm's words for c = a^2 (Q23)
HILBERT_A_OT = (0x3d5d02, 0x7027ed, 0x7d0126, 0x7fae0e)
HILBERT_B_OT = (0x14b481, 0x5dd3e4, 0x790138, 0x7ecbf4)

# The carrier's base frequencies in Hz: [shift][range]. RING follows the MF-102 (2 / 60 Hz), SHIFT the Bode
# 1630 (2 / 31.25 Hz); FREQ adds six octaves. lofi2.asm's step words (2 f / 44100 in Q23): 0x2f9 2.0004 Hz,
# 0x593d 60.05 Hz, 0x2e71 31.25 Hz.
BASE_HZ = ((2.0, 60.0), (2.0, 31.25))
BASE_OT = ((0x0002f9, 0x00593d), (0x0002f9, 0x002e71))
HOLD = 1 << 30                  # DT2: SRR's hold, 1.0
CYCLE = 1 << 32                 # DT2: a carrier cycle


def f32(x):
    """x rounded to a single-precision float."""
    return struct.unpack("<f", struct.pack("<f", x))[0]


F_KB = f32(0.011581514)
F_DUCK = f32(1.0 / 240.0)
F_BASE = tuple(tuple(f32(b / 48000 * CYCLE) for b in r) for r in BASE_HZ)
# the C's literals for those: 178956.969f, 5368709.0f, 2796202.75f


def srr_raw(k):
    """Stock LO-FI's measured hold length at knob k, in 44.1 kHz samples, before its floor at 1 (manifest.py)."""
    return (k + 128) ** 2 / 4096 - 3.5


def brr_bits(k):
    """BRR's step exponent in bits above a 24-bit LSB (manifest.py's _brr_e, before its fixed-point scaling)."""
    t = 1 - (1 - 0.78125 * k / 128) ** 2
    return max(0.0, 0x5C00 * t / 1024 - 1)


def lpf_hz(k):
    """The shelf's allpass break frequency at knob k (manifest.py's _lpf_c): 100 Hz at 0, 16 kHz at 126."""
    return 100.0 * 160.0 ** (min(k, 126) / 126)


def tables(flavour):
    """The device's tables: SRR_INC (the hold's rate), BRR_E (the exponent as an int, bits << ESHIFT),
    LPF_C (the allpass coefficient), and BRR's mantissa pair M[j] = 2^-(j/128), P[j] = 2^(j/128)."""
    if flavour == "ot":
        inc = [min(0x400000, round(0x400000 / max(1.0, srr_raw(k)))) / 0x400000 for k in range(129)]
        e = [round(brr_bits(k) * (1 << 17)) for k in range(129)]
        c = []
        for k in range(129):
            t = math.tan(math.pi * lpf_hz(k) / 44100)
            c.append(round((1 - t) / (1 + t) * (1 << 23)) / (1 << 23))
        m = [min(0x7FFFFF, round(2 ** (-j / 128) * (1 << 23))) / (1 << 23) for j in range(129)]
        p = [2 * m[128 - j] for j in range(128)]
        return inc, e, c, m[:128], p
    # DT2: the same rates in Hz. A hold of L 44.1 kHz samples is L * 48000/44100 samples here, floored at 1
    # (so SRR 0 is a latch every sample: no reduction), as an int rate with 2^30 a latch every sample; the
    # shelf's break frequencies are recomputed at 48 kHz. BRR's exponent is sample-rate free.
    inc = [round(HOLD / max(1.0, srr_raw(k) * 48000.0 / 44100.0)) for k in range(129)]
    e = [round(brr_bits(k) * (1 << 13)) for k in range(129)]
    c = []
    for k in range(129):
        t = math.tan(math.pi * lpf_hz(k) / 48000)
        c.append(f32((1 - t) / (1 + t)))
    m = [f32(2 ** (-j / 128)) for j in range(128)]
    p = [f32(2 ** (j / 128)) for j in range(128)]
    return inc, e, c, m, p


def sine(p):
    """sin(pi p) for p in [-1, 1): the parabola 4p(1-|p|), refined by 0.775 + 0.225|y| (lofi2.asm's)."""
    y = 4.0 * p * (1.0 - abs(p))
    return y * (0.775 + 0.225 * abs(y))


def wrap(p):
    if p >= 1.0:
        return p - 2.0
    if p < -1.0:
        return p + 2.0
    return p


def top(ph):
    """DT2: p in [-1, 1) from a phase word, its top 23 bits (the C's mantissa trick, exactly)."""
    return (((ph ^ 0x80000000) & 0xFFFFFFFF) >> 9) / (1 << 22) - 1.0


def clamp1(x):
    return 1.0 if x > 1.0 else -1.0 if x < -1.0 else x


def trunc_i32(x):
    return int(x)               # C's float-to-int: toward zero


def s32(v):
    v &= 0xFFFFFFFF
    return v - (1 << 32) if v & 0x80000000 else v


class Lofi2:
    def __init__(self, flavour="dt2"):
        self.flavour = flavour
        self.ot = ot = flavour == "ot"
        self.fs = 44100 if ot else 48000
        self.frames = 16 if ot else 32
        self.inc_t, self.e_t, self.c_t, self.mm_t, self.pp_t = tables(flavour)
        # the glides: 1/64 a sample at 44.1 kHz (1.44 ms), spread over the block as a linear ramp
        self.kb = (1.0 - (63.0 / 64.0) ** 16) / 16 if ot else F_KB
        self.snap = 72.0 / (1 << 23) if ot else 2.0 ** -14
        self.duck = 1.0 / 220.5 if ot else F_DUCK            # 5 ms each way
        ha = [w / (1 << 23) for w in HILBERT_A_OT] if ot else [f32(a * a) for a in HILBERT_A]
        hb = [w / (1 << 23) for w in HILBERT_B_OT] if ot else [f32(a * a) for a in HILBERT_B]
        self.hc = (ha, hb)
        self.init()

    def init(self):
        self.mix = self.gain = self.fdbk = self.c = self.kd = 0.0
        self.e = 1.0                    # start fully ducked: the first block takes the knob's MODE
        self.running = 0
        self.held = [0.0, 0.0]
        self.E = 0
        self.ap = [0.0, 0.0]
        self.x1 = [0.0, 0.0]
        self.aprev = [0.0, 0.0]
        self.lastwet = [0.0, 0.0]
        self.hil = [[[0.0, 0.0] for _ in range(16)] for _ in range(2)]   # [parity][section][y2, x2]
        self.parity = 0
        if self.ot:
            self.amph = self.step = self.phase = self.srr = 0.0
            self.inc = 1.0
        else:
            self.amph = self.step = self.phase = self.srr = 0
            self.inc = HOLD

    # ---- per-block decode -------------------------------------------------------------------------------
    def decode(self, params):
        ot = self.ot

        def word(i):
            v = int(params[i])
            return 0 if v < 0 else 0x7FFF if v > 0x7FFF else v

        t = {}
        if ot:
            def kf(i):
                return word(i) / 256.0

            def interp(tab, i):
                w = word(i)
                k, fr = w >> 8, (w & 255) / 256.0
                return tab[k] + fr * (tab[k + 1] - tab[k])

            t["mix"] = kf(MIX) / 128.0
            g = kf(FDBK) / 64.0
            n = 1 if g >= 1.0 else 0
            g -= n
            t["gain"] = (2.0 if n else 1.0) * (1.0 + g * (0.66023 + 0.33977 * g))
            t["fdbk"] = kf(FDBK) / 128.0 * 0.40
            t["amph"] = kf(AMPH) / 128.0 - 0.5
            t["c"] = interp(self.c_t, LPF)
            t["inc"] = interp(self.inc_t, SRR)
            wb = word(BRR)
            e0, e1 = self.e_t[wb >> 8], self.e_t[(wb >> 8) + 1]
            self.E_target = e0 + (((e1 - e0) * (wb & 255)) >> 8)
        else:
            # single precision, in the C's order
            t["mix"] = min(1.0, f32(f32(word(MIX) * f32(1 / 256)) * f32(1 / 127)))
            kf = f32(word(FDBK) * f32(1 / 256))
            t["fdbk"] = f32(f32(kf * f32(1 / 128)) * f32(0.40))
            g = f32(kf * f32(1 / 64))
            if g >= 1.0:
                g = f32(g - 1.0)
                t["gain"] = f32(2.0 * f32(1.0 + f32(g * f32(f32(0.66023) + f32(f32(0.33977) * g)))))
            else:
                t["gain"] = f32(1.0 + f32(g * f32(f32(0.66023) + f32(f32(0.33977) * g))))
            t["amph"] = (word(AMPH) - 16384) * 65536
            w = word(LPF)
            k, fr = w >> 8, f32((w & 255) * f32(1 / 256))
            t["c"] = f32(self.c_t[k] + f32(fr * f32(self.c_t[k + 1] - self.c_t[k])))

            def interp_i(tab, w):
                k = w >> 8
                return tab[k] + ((tab[k + 1] - tab[k]) >> 8) * (w & 255)

            t["inc"] = interp_i(self.inc_t, word(SRR))
            self.E_target = interp_i(self.e_t, word(BRR))
        rng = 1 if (word(RNGE) >> 8) >= 64 else 0
        knob_mode = ((word(MODE) >> 8) * 3) >> 7
        t["kd"] = 0.0 if (word(LPF) >> 8) == 127 else 0.75
        # the MODE duck: the running mode follows the knob only once the modulator is fully out
        if self.e >= 1.0:
            self.running = knob_mode
        self.dduck = -self.duck if knob_mode == self.running else self.duck
        shift = 1 if self.running else 0
        # FREQ: six octaves, 2^frac by lofi2.asm's quadratic (exact at the octaves)
        if ot:
            o = 6.0 * word(FREQ) / 256.0 / 128.0
            n = int(o)
            f = o - n
            h2 = 1.0 + f * (0.65625 + f * 0.34375)
            t["step"] = BASE_OT[shift][rng] / (1 << 23) * h2 * (1 << n)    # [-1, 1) a cycle
        else:
            o = f32(f32(word(FREQ) * f32(1 / 256)) * f32(0.046875))
            n = int(o)
            f = f32(o - n)
            h2 = f32(1.0 + f32(f * f32(0.65625 + f32(f * 0.34375))))
            t["step"] = trunc_i32(f32(f32(F_BASE[shift][rng] * h2) * float(1 << n)))
        # the direction: DOWN runs the carrier backwards (never through 0 Hz: the step in use takes the sign)
        self.step = abs(self.step)
        if self.running == 1:
            t["step"] = -t["step"]
            self.step = -self.step
        # each glide's per-sample step for this block, or a snap onto its target
        self.d = {}
        ints = () if ot else ("amph", "step", "inc")
        for name in ("mix", "gain", "fdbk", "amph", "c", "kd", "step", "inc"):
            cur = getattr(self, name)
            if name in ints:
                st = trunc_i32(f32(f32(float(t[name] - cur)) * F_KB))
                if st == 0:
                    setattr(self, name, t[name])
                self.d[name] = st
                continue
            diff = t[name] - cur
            if abs(diff) < self.snap:
                setattr(self, name, t[name])
                self.d[name] = 0.0
            else:
                self.d[name] = diff * self.kb

    # ---- one block, in place: L and R lists of self.frames floats ----------------------------------------
    def block(self, L, R, params):
        ot = self.ot
        self.decode(params)
        d = self.d
        ha, hb = self.hc
        outL, outR = [], []
        for n in range(len(L)):
            dry = (L[n], R[n])
            self.mix += d["mix"]
            self.gain += d["gain"]
            self.fdbk += d["fdbk"]
            self.amph += d["amph"]
            self.c += d["c"]
            self.kd += d["kd"]
            self.step += d["step"]
            self.inc += d["inc"]
            self.e = min(1.0, max(0.0, self.e + self.dduck))
            mm = self.mix * (1.0 - self.e)
            if ot:
                self.phase = wrap(self.phase + self.step)
                p = self.phase
                pr = wrap(self.phase + self.amph)
                pc = wrap(self.phase + 0.5)
            else:
                self.phase = (self.phase + self.step) & 0xFFFFFFFF
                p = top(self.phase)
                pr = top((self.phase + self.amph) & 0xFFFFFFFF)
                pc = top((self.phase + 0x40000000) & 0xFFFFFFFF)
            v = [0.0, 0.0]
            if self.running == 0:
                car = 4.0 * p * (1.0 - abs(p))
                v[0] = clamp1(dry[0] * car * self.gain)
                car = 4.0 * pr * (1.0 - abs(pr))
                v[1] = clamp1(dry[1] * car * self.gain)
            else:
                sn = sine(p)
                cs = sine(pc)
                h = self.hil[self.parity]
                for ch in range(2):
                    x = 0.5 * dry[ch] + self.fdbk * self.lastwet[ch]
                    if ot:
                        x = clamp1(x)
                    a = x
                    for i in range(4):
                        sec = h[8 * ch + i]
                        y = ha[i] * (a + sec[0]) - sec[1]
                        sec[1] = a
                        sec[0] = y
                        a = y
                    b = x
                    for i in range(4):
                        sec = h[8 * ch + 4 + i]
                        y = hb[i] * (b + sec[0]) - sec[1]
                        sec[1] = b
                        sec[0] = y
                        b = y
                    i_ = self.aprev[ch]
                    self.aprev[ch] = a
                    wet = clamp1(2.0 * (i_ * cs + b * sn))
                    self.lastwet[ch] = wet
                    v[ch] = wet
                self.parity ^= 1
            mixed = [dry[ch] + mm * (v[ch] - dry[ch]) for ch in range(2)]
            if ot:
                mixed = [clamp1(x) for x in mixed]
            # BRR's exponent glides a sample at a time
            dE = self.E_target - self.E
            stp = (dE >> 6) if ot else ((dE * 941) >> 16)
            self.E = self.E_target if stp == 0 else self.E + stp
            # SRR: a fractional hold, latched when the phase wraps
            self.srr += self.inc
            one = 1.0 if ot else HOLD
            if self.srr >= one:
                self.srr -= one
                self.held = list(mixed)
            outs = []
            for ch in range(2):
                x = self.held[ch]
                if self.E != 0:
                    x = self.quantise(x)
                # the shelf: a first-order allpass, y = x - kd (x - ap) / 2
                ap = self.c * (self.ap[ch] - x) + self.x1[ch]
                self.x1[ch] = x
                self.ap[ch] = clamp1(ap) if ot else ap
                y = x - self.kd * (0.5 * (x - ap))
                outs.append(clamp1(y) if ot else y)
            outL.append(outs[0])
            outR.append(outs[1])
        if not ot:
            self.flush()
        return outL, outR

    def quantise(self, x):
        """round(x / q) * q with q = 2^(E - 23) of full scale: E bits above a 24-bit LSB (half to even)."""
        if self.ot:
            n = self.E >> 17
            j = (self.E >> 10) & 127
            r = x * (1 << 23) * self.mm_t[j] / (1 << n)
            return float(round(r)) * (1 << n) * self.pp_t[j] / (1 << 23)
        e = self.E if self.E >= 2 << 13 else 2 << 13           # the step's floor: 2 bits (-126 dB)
        n = e >> 13
        j = (e >> 6) & 127
        inv_q = f32(2.0 ** (23 - n) * self.mm_t[j])
        q = f32(2.0 ** (n - 23) * self.pp_t[j])
        r = x * inv_q
        lim = 4194303.0
        r = lim if r > lim else -lim if r < -lim else r
        return float(round(r)) * q

    def flush(self):
        """States under 2^-50 go to exactly 0 once a block, so a tail ends in exact silence (the shifter's only
        in a block the shifter ran). A NaN, an inf or a state at 2^21 or over (only a non-finite or absurd input
        leaves one) goes to 0 too, so the effect recovers on the next block."""
        T, BIG = 2.0 ** -50, 2.0 ** 21
        for arr in (self.ap, self.x1, self.held):
            for i in range(2):
                if not T <= abs(arr[i]) < BIG:
                    arr[i] = 0.0
        if self.running == 0:
            return                      # RING: the shifter's states are left as they are
        for par in self.hil:
            for sec in par:
                for i in range(2):
                    if not T <= abs(sec[i]) < BIG:
                        sec[i] = 0.0
        for arr in (self.aprev, self.lastwet):
            for i in range(2):
                if not T <= abs(arr[i]) < BIG:
                    arr[i] = 0.0

    def run(self, L, R, schedule):
        """L, R: lists of floats (a whole number of blocks). schedule(block) -> the 16-word params row."""
        n = self.frames
        oL, oR = [], []
        for b in range(len(L) // n):
            a, z = b * n, (b + 1) * n
            x, y = self.block(L[a:z], R[a:z], schedule(b))
            oL += x
            oR += y
        return oL, oR


def row(**kw):
    """A params row from names and knob values (floats allowed: the fraction goes in bits 7-0)."""
    names = {"FREQ": FREQ, "MIX": MIX, "FDBK": FDBK, "SRR": SRR, "BRR": BRR, "LPF": LPF, "RNGE": RNGE,
             "MODE": MODE, "AMPH": AMPH}
    v = [0] * 16
    for k, dv in DEFAULTS.items():
        v[k] = dv << 8
    for name, val in kw.items():
        v[names[name]] = int(round(val * 256))
    return v


MODE_VALUE = {"RING": 0, "DOWN": 64, "UP": 127}       # zones of value * 3 / 128
RNGE_VALUE = {"LOW": 0, "HIGH": 127}
