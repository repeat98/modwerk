// SPDX-License-Identifier: GPL-3.0-or-later
// PHASER LITE, a send effect for the Modwerk base on the Analog Rytm MKII: one record in the base's FX list (mw_fx).
// A small, cheap phaser: one chain of first-order all-pass stages, 2 or 4 (the 4POLE switch), its centre FREQ
// swept by a sine LFO (RATE, DEPTH), RES feeding the output back, the send and the chain's output mixed half and
// half. WIDTH turns the right side's wet part from the left's (0: mono) to its opposite (127: the right's peaks
// where the left has notches; summed to mono, no phasing): one multiply a sample. The stages are PHASER's arithmetic (its coefficient table, at a
// quarter of the level, one multiply a stage), unrolled, their state held in registers for the block: a stage's
// input from the sample before is the stage before's output from it, so four stages keep five words. 24 kHz.
//
// An all-pass overshoots its input: with sends near full scale a stage's product can pass 32 bits and wrap (a
// crack, as in PHASER). Each stage's difference is held within the most that the block's largest |a| can multiply
// in 32 bits (one divide a block, one unsigned test a stage), so nothing wraps. The stages' products are rounded
// towards zero (q15), so the chain falls to silence when the send stops.
//
// REV (G) sends the return, dry and wet together (the phasing is in their sum), into stock's reverb, as the DELAY
// page's REV does: render keeps each block's return, and the base's ev_fx_sends handler (phaser_lite_rev) adds it
// to the reverb's send in the block after, before the reverb runs. A full block renders twice and a light one not
// at all, so the kept returns are a queue of two; the handler takes one a block, brought up to 48 kHz linearly,
// REV's gain stepped across it. With REV at 0, or with another effect chosen, nothing is kept or added, and the
// reverb rests as before.
#include "modwerk/fx.h"
#include "modwerk/fx-sends.h"
#include "allpass.h"

#define N24 MW_FX_N24
#define FB_MAX 27720                // RES at 127: 0.85 of the output fed back, PHASER's most

static int z0, z1, z2, z3, z4;     // the chain's input and the four stages' outputs, the sample before
static int ap_a, ph_last, mix = 64;      // mix: the 4-pole output's share, 0..64 (Q6), fading after the switch
static unsigned phase;

// REV: the returns kept for the reverb (chunk, side, sample), the chunks written and read, REV's gain as render
// last read it (Q15) and as the handler last left it, and the last value added a side (the linear step).
static int rq[2][2][N24];
static unsigned rq_w, rq_r;
static int rev_g, rev_h, rev_l, rev_r;

// A saturating add for the reverb's send words, as stock's send mixer saturates them: sats on the ColdFire.
static inline int sat_add(int a, int b)
{
#ifdef __mcoldfire__
    __asm__("add.l %1,%0\n\tsats.l %0" : "+d"(a) : "d"(b) : "cc");
    return a;
#else
    long long s = (long long)a + b;
    return s > 0x7fffffff ? 0x7fffffff : s < -0x7fffffff - 1 ? -0x7fffffff - 1 : (int)s;
#endif
}

// ev_fx_sends: one kept return into the reverb's send, 32 stereo frames. A sample's word is 2 v g, v the return
// (within +-65535) and g REV's gain (Q15, so v g fits 32 bits), and the frame before it gets the mean of it and
// the sample before; both saturate, as the send's words do. At REV 127 the return goes in as v << 16, half the
// level of the sends that came in, and a return past the send's full scale clips there. Squared as stock's levels
// are: 90 is -6 dB of it.
void phaser_lite_rev(int *delay_send, int *reverb_send)
{
    int f, g, dg, l, r, a, b;
    const int *ql, *qr;
    (void)delay_send;
    if (rq_w == rq_r) return;                   // PHASER LT does not run, or REV is at 0
    ql = rq[rq_r & 1][0]; qr = rq[rq_r & 1][1];
    rq_r++;
    g = rev_h; dg = (rev_g - g) >> 4;
    a = rev_l; b = rev_r;
    for (f = 0; f < N24; f++, reverb_send += 4) {
        g += dg;
        l = ql[f] * g; r = qr[f] * g;
        reverb_send[0] = sat_add(reverb_send[0], sat_add(a, l)); reverb_send[1] = sat_add(reverb_send[1], sat_add(b, r));
        reverb_send[2] = sat_add(reverb_send[2], sat_add(l, l)); reverb_send[3] = sat_add(reverb_send[3], sat_add(r, r));
        a = l; b = r;
    }
    rev_h = rev_g;
    rev_l = a; rev_r = b;
}

static int clamp(int v, int lim) { return v > lim ? lim : v < -lim ? -lim : v; }

// A stage's difference held within +-lim (0 < lim <= 2^30), in one unsigned test where it is within, as it almost
// always is; the rare hold is a call, out of the loop's way (not cold: that would need .text.unlikely).
static int __attribute__((noinline)) hold(int d, int lim) { return d < 0 ? -lim : lim; }
#define HOLD(d) (__builtin_expect((unsigned)(d) + (unsigned)lim > lim2, 0) ? hold(d, lim) : (d))

// A stage's product in Q15, rounded towards zero. Rounded down (>> 15 alone) a stage can hold a small value for
// ever once the input stops (with a near -1, |y| below about 1 / (1 - |a|) maps to itself): a DC step of up to
// 800 (-38 dBFS) that the base's reset after 2 s idle clicks off. Towards zero, every |y| falls to 0. The feedback
// keeps >> 15: what it can hold is a unit or two (-90 dBFS), not worth the instructions.
static inline int q15(int p) { return (p + ((p >> 31) & 32767)) >> 15; }

// A quarter of a sine, 65 points: sin(i * pi / 128) * 32767.
static const short qsine[65] = {
    0, 804, 1608, 2410, 3212, 4011, 4808, 5602, 6393, 7179, 7962, 8739, 9512,
    10278, 11039, 11793, 12539, 13279, 14010, 14732, 15446, 16151, 16846, 17530, 18204, 18868,
    19519, 20159, 20787, 21403, 22005, 22594, 23170, 23731, 24279, 24811, 25329, 25832, 26319,
    26790, 27245, 27683, 28105, 28510, 28898, 29268, 29621, 29956, 30273, 30571, 30852, 31113,
    31356, 31580, 31785, 31971, 32137, 32285, 32412, 32521, 32609, 32678, 32728, 32757, 32767
};

// The sine LFO: phase (a whole cycle in 2^32) -> -32767..32767, read between the table's points. Once a block.
static int lfo(unsigned ph)
{
    unsigned x = (ph >> 14) & 0xffff;               // where in the quarter, 16 bits
    int i, s;
    if (ph & 0x40000000u) x = 0x10000u - x;         // the second and fourth quarters run back down
    i = (int)(x >> 10);                             // 0..64
    s = i < 64 ? qsine[i] + (((qsine[i + 1] - qsine[i]) * (int)(x & 1023)) >> 10) : 32767;
    return ph & 0x80000000u ? -s : s;
}

static void reset(int *work)
{
    (void)work;
    z0 = z1 = z2 = z3 = z4 = 0;
    ap_a = ph_last = 0;
    mix = 64;                                   // a fade from 4 to 2 if 4POLE is off: four blocks, from silence
    rq_r = rq_w;                                // REV: nothing kept, the gain from 0
    rev_g = rev_h = rev_l = rev_r = 0;
}

static void render(const int *x, int *L, int *R, const unsigned char *par, int *work)
{
    // Once a block: the LFO, the coefficient's target and its step, the feedback.
    int centre = 26 + par[0] * 229 / 127;       // FREQ: 20 Hz - 10 kHz (allpass_a read at 24 kHz)
    int fb = par[1] * FB_MAX / 127;             // RES
    int range = par[3] * 102 / 127;             // DEPTH: up to 4 octaves either way
    int rw = 64 - par[5] * 128 / 127;           // WIDTH: the right's wet gain, +64 (the left's) .. -64, Q6
    int four = par[4] != 0;                     // 4POLE: 4 stages, else 2
    int idx = centre + ((range * lfo(phase)) >> 15), a = ap_a, step, f, amax, m, lim;
    int s0 = z0, s1 = z1, s2 = z2, s3 = z3, s4 = z4, last = ph_last;
    unsigned lim2;
    (void)work;
    __asm__("" : "+d"(fb));                     // one multiply a sample: GCC otherwise splits fb back into two
    idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
    step = (allpass_a[idx] - a) / N24;
    amax = a < 0 ? -a : a;                      // the block's largest |a|: at one end of its ramp
    m = a + step * N24;
    if (m < 0) m = -m;
    if (m > amax) amax = m;
    lim = amax > 1 ? 0x7fffffff / amax : 1 << 30;  // the largest stage difference whose product fits
    if (lim > 1 << 30) lim = 1 << 30;           // more than a stage can reach
    lim2 = 2u * (unsigned)lim;
    phase += (mw_fx_rate[par[2]] >> 1) * 32;    // RATE: 0.01 - 5 Hz

    if (four ? mix != 64 : mix != 0) {
        // The switch moved: 64 samples (2.7 ms, four blocks) from one output to the other, all four stages
        // running; from 2, the two stages that rested start level with the second's output.
        int dm = four ? 1 : -1;
        if (four && mix == 0) s3 = s4 = s2;
        for (f = 0; f < N24; f++) {
            int in = x[f], v = (in >> 2) + ((fb * last) >> 15), y, d, t2, wet;
            a += step;
            d = v - s1; y = q15(a * HOLD(d)) + s0; s0 = v;
            d = y - s2; v = q15(a * HOLD(d)) + s1; s1 = y; t2 = v;
            d = v - s3; y = q15(a * HOLD(d)) + s2; s2 = v;
            d = y - s4; v = q15(a * HOLD(d)) + s3; s3 = y; s4 = v;
            mix += dm;
            mix = mix < 0 ? 0 : mix > 64 ? 64 : mix;
            last = clamp(t2 + (((v - t2) * mix) >> 6), 16383);
            wet = last * 2;
            L[f] = (in >> 1) + wet;
            R[f] = (in >> 1) + ((wet * rw) >> 6);
        }
    } else if (four) {
        for (f = 0; f < N24; f++) {
            int in = x[f], v = (in >> 2) + ((fb * last) >> 15), y, d, wet;
            a += step;
            d = v - s1; y = q15(a * HOLD(d)) + s0; s0 = v;
            d = y - s2; v = q15(a * HOLD(d)) + s1; s1 = y;
            d = v - s3; y = q15(a * HOLD(d)) + s2; s2 = v;
            d = y - s4; v = q15(a * HOLD(d)) + s3; s3 = y; s4 = v;
            last = clamp(v, 16383);
            wet = last * 2;
            L[f] = (in >> 1) + wet;
            R[f] = (in >> 1) + ((wet * rw) >> 6);
        }
    } else {
        for (f = 0; f < N24; f++) {
            int in = x[f], v = (in >> 2) + ((fb * last) >> 15), y, d, wet;
            a += step;
            d = v - s1; y = q15(a * HOLD(d)) + s0; s0 = v;
            d = y - s2; v = q15(a * HOLD(d)) + s1; s1 = y; s2 = v;
            last = clamp(v, 16383);
            wet = last * 2;
            L[f] = (in >> 1) + wet;
            R[f] = (in >> 1) + ((wet * rw) >> 6);
        }
    }
    z0 = s0; z1 = s1; z2 = s2; z3 = s3; z4 = s4;
    ap_a = a;
    ph_last = last;

    // REV: the return kept for the handler (the oldest dropped if a third would wait).
    rev_g = par[6] * par[6] * 2;                // 0..32258, Q15
    if (rev_g | rev_h) {
        int *ql = rq[rq_w & 1][0], *qr = rq[rq_w & 1][1];
        for (f = 0; f < N24; f++) { ql[f] = L[f]; qr[f] = R[f]; }
        rq_w++;
        if (rq_w - rq_r > 2) rq_r = rq_w - 2;
    }
}

static const char *text(int k, int v)
{
    if (k == 4) return v ? "4P" : "2P";
    if (k == 5) return v == 0 ? "MONO" : v == 127 ? "INV" : 0;
    return 0;
}

const struct mw_fx phaser_lite_fx = {
    MW_FX_ABI, 5, 0, MW_FX_24K | MW_FX_LIFT, 256, 0, "PHASER LT",
    { { "FREQ", MW_IC_TUNE, 80, 0 }, { "RES", MW_IC_DIAL, 64, 0 }, { "RATE", MW_IC_DIAL, 50, 0 },
      { "DEPTH", MW_IC_DEPTH, 80, 0 }, { "4POLE", MW_IC_SWITCH, 1, 0 }, { "WIDTH", MW_IC_WIDTH, 0, 0 },
      { "REV", MW_IC_DIAL, 0, 0 }, { "", MW_IC_EMPTY, 0, 0 } },
    reset, render, text
};
