/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Sidechain Shaper's arithmetic, apart from the unit's addresses so tests/host_test.c runs it on a computer. */
#ifndef SIDECHAIN_DSP_H
#define SIDECHAIN_DSP_H

#include <stdint.h>
#define SC_UNITY 32767
#define SC_DEP_MAX 127
#define SC_POINTS 128               /* a shape: 128 points a quarter note, and a 129th for the end */
#define SC_PARAM 64                 /* SHAPE and SYMMETRY: -64..+63, 0 the default */
#define SC_KNOB_MAX 127             /* SMOOTH and OFFSET: 0..127, 0 the default */

/* The gain shape, made from four knobs every time one moves (never in the audio block):
 *  - a ramp from silence on the beat up to unity, then unity to the end;
 *  - SYMMETRY: where the ramp gets there, half way at 0, early (-) or late (+);
 *  - SHAPE: the ramp's bend, straight at 0, low then steep (+) or steep then flat (-): u / (u + b (1 - u)),
 *    b = 2^(SHAPE / 16);
 *  - SMOOTH: the shape as a loop, rounded by a one-pole filter run forwards then backwards (no lag), 0 off;
 *  - FLIP: bit 0 the shape back to front in time, bit 1 upside down (unity becomes silence);
 *  - OFFSET: the whole loop later, by OFFSET / 128 of its length; 127 is nearly back where it started.
 * With SMOOTH, FLIP and OFFSET at 0 the shape starts at silence on the beat. out[128] is the value the length
 * ends on (a key restart holds it until the next hit). */
#define SC_FLIP_H 1
#define SC_FLIP_V 2
static inline int sc_pow2_q8(int x_q8)          /* 2^(x / 256), Q8, for |x| < 8 * 256 */
{
    int ip = x_q8 >> 8, f = x_q8 & 255;
    int m = 256 + (f * 168 >> 8) + (f * f * 88 >> 16);     /* 2^f within 0.3 % */
    return ip >= 0 ? m << ip : m >> -ip;
}

static inline void sc_build(unsigned short *out, int shape, int sym, int smooth, int offset, int flip)
{
    int a[SC_POINTS], i, b, knee, p, end = SC_UNITY;
    if (shape < -SC_PARAM) shape = -SC_PARAM; else if (shape > SC_PARAM - 1) shape = SC_PARAM - 1;
    if (sym < -SC_PARAM) sym = -SC_PARAM; else if (sym > SC_PARAM - 1) sym = SC_PARAM - 1;
    if (smooth < 0) smooth = 0; else if (smooth > SC_KNOB_MAX) smooth = SC_KNOB_MAX;
    offset &= SC_POINTS - 1;
    b = sc_pow2_q8(shape * 16);                             /* Q8: 1/16 .. 16 */
    knee = SC_POINTS / 2 + sym * 60 / SC_PARAM;             /* points: 4 .. 123 */
    for (i = 0; i < SC_POINTS; i++) {
        int u = i >= knee ? 32768 : i * 32768 / knee, den;
        if (u >= 32768) { a[i] = SC_UNITY; continue; }
        den = u + (b * (32768 - u) >> 8);
        a[i] = den > 0 ? (int)(((unsigned)u << 15) / (unsigned)den) : 0;
        if (a[i] > SC_UNITY) a[i] = SC_UNITY;
    }
    /* SMOOTH: the pole, Q15, from a time constant of 0 .. 10 points, squared on the knob for fine low values */
    {
        int tau = smooth * smooth * 2560 / (SC_KNOB_MAX * SC_KNOB_MAX);   /* Q8 points */
        p = tau * 32768 / (tau + 256);
    }
    if (p > 0) {
        int y = a[SC_POINTS - 1], k;
        for (k = 0; k < 3 * SC_POINTS; k++) {                 /* forwards round the loop, settled by the third */
            int x = a[k & (SC_POINTS - 1)];
            y = x + ((y - x) * p >> 15);
            if (k >= 2 * SC_POINTS) a[k & (SC_POINTS - 1)] = y;
        }
        y = a[0];
        for (k = 3 * SC_POINTS - 1; k >= 0; k--) {          /* and backwards */
            int x = a[k & (SC_POINTS - 1)];
            y = x + ((y - x) * p >> 15);
            if (k < SC_POINTS) a[k] = y;
        }
        end = a[0];                                         /* the loop closes */
    }
    if (flip & SC_FLIP_H) {                                 /* t -> 1 - t: the end comes first */
        int r[SC_POINTS];
        r[0] = end;
        for (i = 1; i < SC_POINTS; i++)
            r[i] = a[SC_POINTS - i];
        end = a[0];
        for (i = 0; i < SC_POINTS; i++)
            a[i] = r[i];
    }
    if (flip & SC_FLIP_V) {
        for (i = 0; i < SC_POINTS; i++)
            a[i] = SC_UNITY - a[i];
        end = SC_UNITY - end;
    }
    for (i = 0; i < SC_POINTS; i++)
        out[i] = (unsigned short)a[(i - offset) & (SC_POINTS - 1)];
    out[SC_POINTS] = offset ? out[0] : (unsigned short)end;  /* moved, the loop closes inside the length */
}

/* A shape's gain at a place in the quarter note (phase Q16, 0..65535), Q15, linear between points. */
static inline int sc_curve(const unsigned short *c, unsigned phase)
{
    unsigned i = (phase & 0xffff) >> 9, f = (phase >> 2) & 127;
    return (int)(c[i] + (((int)c[i + 1] - (int)c[i]) * (int)f >> 7));
}

/* The ducked tracks' gain, Q15: unity at MIX 0, the shape itself at MIX 127. */
static inline int sc_gain(int curve_q15, int dep)
{
    int d = dep < 0 ? 0 : dep > SC_DEP_MAX ? SC_DEP_MAX : dep;
    return SC_UNITY - ((SC_UNITY - curve_q15) * d + SC_DEP_MAX / 2) / SC_DEP_MAX;
}

/* A quarter note's phase step a block, Q24, from stock's tempo word (BPM x 120). The musical clock moves two
 * tempo words a block and a quarter note is 24 pulses of 900,000: phase = blocks x 2 x tempo / 21,600,000. */
#define SC_PHASE_END 0xffffffu
static inline unsigned sc_phase_step(int tempo)
{
    if (tempo <= 0 || tempo > 400 * 120)
        tempo = 120 * 120;
    return ((unsigned)tempo * 50902u + 16384u) >> 15;           /* x 2^25 / 21,600,000 = 1.553411, as 50,902 / 32,768 */
}

/* Where in a length of `period` pulses the sequencer is, Q16: count is the next pulse's number since PLAY (24 a
 * quarter note) and to_next the musical-clock units still to go to it, 0..900,000. */
static inline unsigned sc_cycle_phase(int count, int to_next, int period)
{
    int q = count % period, frac;
    if (q < 0) q += period;
    if (to_next < 0) to_next = 0;
    if (to_next > 900000) to_next = 900000;
    frac = 65536 - (int)(((unsigned)to_next * 4772u) >> 16);           /* x 65,536 / 900,000: since the pulse before */
    return (unsigned)((((q + period - 1) % period) * 65536 + frac) / period) & 0xffff;
}

static inline unsigned sc_quarter_phase(int count, int to_next)
{
    return sc_cycle_phase(count, to_next, 24);
}

/* RATE: the shape's length, in pulses (24 a quarter): 1/16 .. 4 bars, 1/4 the third */
#define SC_RATES 8
#define SC_RATE_QUARTER 3
static const short sc_rate_pulses[SC_RATES] = { 3, 6, 12, 24, 48, 96, 192, 384 };

/* The key's hit detector: one block's peak at a time, 16-bit scale. A hit is a peak over SC_HIT_FLOOR that at
 * least doubles the level held from earlier blocks, and comes SC_HIT_GAP blocks or more after the last hit. */
#define SC_HIT_FLOOR 600        /* about -35 dBFS */
#define SC_HIT_GAP 45           /* about 30 ms */
struct sc_detect {
    int level, since;
};

static inline int sc_detect_block(struct sc_detect *d, int peak)
{
    int hit = 0;
    if (d->since < 1000)
        d->since++;
    if (peak > SC_HIT_FLOOR && peak > 2 * d->level && d->since >= SC_HIT_GAP) {
        hit = 1;
        d->since = 0;
    }
    d->level = peak > d->level ? peak : d->level - (d->level >> 4);     /* falls about 0.4 dB a block */
    return hit;
}

#endif
