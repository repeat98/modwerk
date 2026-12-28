"""Air Chorus on the Digitakt II: the reference model of the port (float64, 48 kHz, 32-frame blocks).

SPDX-License-Identifier: MIT. A port of Chris Johnson's Airwindows Chorus (MIT), copyright (c) 2018 Chris Johnson;
Digitakt II port copyright (c) 2026 Jannik Aßfalg, under the same MIT terms (LICENSE at the folder's root).

This is the definition the C code is tested against. It is the Octatrack module's reference.py (a transcription of
ChorusProc.cpp) moved to 48 kHz by meaning, plus the Octatrack engine's control glides:
- the LFO in Hz: k^4 x 0.001 rad a sample at 44.1 kHz (7.0187 Hz at k = 1), so k^4 x 0.001 x 44100/48000 here,
  as a phase word of 2^32 a cycle advanced by the nearest whole count (the rate is within 0.5 count of nominal);
- the centre delay in seconds: k^4 x 4079.824 samples at 44.1 kHz (92.513 ms), k^4 x 4440.6248 here;
- the glides in seconds: the engine's pole of 1/1024 a sample at 44.1 kHz (23.2 ms) is 1 - (1 - 1/1024)^(44100/48000)
  here; SPEED one pole, RANGE and DEPTH two in cascade; the first block starts each glide on its target;
- in samples, as the original keeps them at every sample rate: the air stage (1/256, 1/1.0001) and the read's
  /50 correction, which answer the three-point read's own loss of highs;
- what goes into the ring is limited to +-FULL (1.0, full scale), as the Octatrack's store into its ring saturates;
- a send effect: slot 5 is DEP, the original's wet as the sweep's depth and the air's amount, and the output is the
  wet part alone (the original's at wet 1: the send's level is the dry/wet balance).
The snaps and the air flush of the C code are part of the definition (they decide exact silence and a depth of
exactly 0 or 1), and so is its cold start: for the first COLD blocks after init the read is at offset 0 and the
output silent, while the C code clears its rings a slice a block.
"""
import math

FS = 48000
FRAMES = 32
SPD_TOP = 0.001 * 44100 / FS / (2 * math.pi) * 2 ** 32  # phase counts a sample at k = 1
RNG_TOP = int(16386 * 0.499) * 0.499 * FS / 44100       # samples at k = 1
# The engine's pole of 1/1024 at 44.1 kHz moved to FS, as the float32 constants the C code multiplies by (they put
# the time constant 2.6e-5 off the exact one; the model takes them so a long glide runs the same course).
GLIDE = 0.0008972524083219469       # float32 of 1 - (1 - 1/1024)^(44100/48000)
KEEP = 0.999102771282196            # float32 of 1 - that
SNAP_SPD = 2 ** -8
SNAP_RNG = 2 ** -16
SNAP_DEP = 2 ** -24
SNAP_AIR = 2 ** -24
FULL = 1.0                          # the bus value that is full scale; the ring input is limited to +-FULL
DEFAULTS = {0: 64, 1: 64, 5: 127}
COLD = 16
TWO_PI_32 = 2 * math.pi / 2 ** 32


def knob(v):
    v = max(0, min(127, int(v)))
    return 1.0 if v == 127 else v / 128.0


class Chorus:
    def __init__(self):
        self.line = [[0.0] * 16384 for _ in range(2)]
        self.prev = [0.0, 0.0]
        self.even = [0.0, 0.0]
        self.odd = [0.0, 0.0]
        self.phase = 1 << 30                    # pi/2
        self.wp = 0
        self.seeded = False
        self.cold = COLD
        self.spd_t = self.rng_t = self.dep_t = 0.0
        # each glide as its distance from its target: value = target + e (as the C code keeps them)
        self.es = self.er1 = self.er2 = self.ed1 = self.ed2 = 0.0
        for i, v in DEFAULTS.items():
            self.set(i, v)
        self.offsets = None                     # a list to record each sample's read offset

    def set(self, index, value):
        k = knob(value)
        if index == 0:
            t = k ** 4 * SPD_TOP
            self.es += self.spd_t - t
            self.spd_t = t
        elif index == 1:
            t = k ** 4 * RNG_TOP
            self.er1 += self.rng_t - t
            self.er2 += self.rng_t - t
            self.rng_t = t
        elif index == 5:
            self.ed1 += self.dep_t - k
            self.ed2 += self.dep_t - k
            self.dep_t = k

    def block(self, left, right):
        """One block (an even number of frames) in place."""
        if not self.seeded:
            self.es = self.er1 = self.er2 = self.ed1 = self.ed2 = 0.0
            self.seeded = True
        if abs(self.es) < SNAP_SPD:
            self.es = 0.0
        if abs(self.er1) < SNAP_RNG and abs(self.er2) < SNAP_RNG:
            self.er1 = self.er2 = 0.0
        if abs(self.ed1) < SNAP_DEP and abs(self.ed2) < SNAP_DEP:
            self.ed1 = self.ed2 = 0.0
        es, er1, er2, ed1, ed2 = self.es, self.er1, self.er2, self.ed1, self.ed2
        on = 1.0
        if self.cold > 0:
            self.cold -= 1
            on = 0.0
        phase, wp = self.phase, self.wp
        prev, even, odd, line = self.prev, self.even, self.odd, self.line
        rec = self.offsets
        chans = (left, right)
        for n in range(len(left)):
            es *= KEEP
            er1 *= KEEP
            er2 += (er1 - er2) * GLIDE
            ed1 *= KEEP
            ed2 += (ed1 - ed2) * GLIDE
            r2 = self.rng_t + er2
            w2 = self.dep_t + ed2
            off = (r2 + r2 * w2 * math.sin(TWO_PI_32 * phase)) * on
            if rec is not None:
                rec.append(off)
            age = math.floor(off)
            f = off - age
            flip = n % 2 == 0                   # blocks are even: every block starts with flip set
            for c in (0, 1):
                x = chans[c]
                dry = x[n]
                delta = prev[c] - dry
                if flip:
                    even[c] += delta
                    odd[c] -= delta
                    fac = even[c]
                else:
                    odd[c] += delta
                    even[c] -= delta
                    fac = odd[c]
                odd[c] = (odd[c] - (odd[c] - even[c]) / 256) / 1.0001
                even[c] = (even[c] - (even[c] - odd[c]) / 256) / 1.0001
                prev[c] = dry
                buf = line[c]
                buf[wp] = max(-FULL, min(FULL, dry + fac * w2))
                s0 = buf[(wp - age) & 16383]
                s1 = buf[(wp - age - 1) & 16383]
                s2 = buf[(wp - age - 2) & 16383]
                e = (s0 * (1 - f) + s1 + s2 * f - ((s0 - s1) - (s1 - s2)) / 50) * 0.5
                x[n] = e * on
            wp = (wp + 1) & 16383
            phase = (phase + int(self.spd_t + es + 0.5)) & 0xffffffff
        for c in (0, 1):
            if abs(even[c]) < SNAP_AIR:
                even[c] = 0.0
            if abs(odd[c]) < SNAP_AIR:
                odd[c] = 0.0
        self.es, self.er1, self.er2, self.ed1, self.ed2 = es, er1, er2, ed1, ed2
        self.phase, self.wp = phase, wp


def render(left, right, rows, frames=FRAMES, chorus=None):
    """rows: one 12-value knob row a block (-1 or None leaves a value); returns the output lists and the model."""
    ch = chorus or Chorus()
    out_l, out_r = list(left), list(right)
    for b, row in enumerate(rows):
        for i, v in enumerate(row):
            if v is not None and v >= 0:
                ch.set(i, v)
        sl = slice(b * frames, (b + 1) * frames)
        bl, br = out_l[sl], out_r[sl]
        ch.block(bl, br)
        out_l[sl], out_r[sl] = bl, br
    return out_l, out_r, ch
