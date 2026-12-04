/* SPDX-License-Identifier: GPL-2.0-or-later */
/* SIDECHAIN's arithmetic, apart from the unit's addresses so tests/host_test.c runs it on a computer. */
#ifndef SIDECHAIN_DSP_H
#define SIDECHAIN_DSP_H

#include <stdint.h>
#include "curves.h"

#define SC_UNITY 32767
#define SC_DEP_MAX 127

/* The curve's gain at a place in the quarter note (phase Q16, 0..65535), Q15, linear between points. */
static inline int sc_curve(int shape, unsigned phase)
{
    const unsigned short *c = curve_table[shape & (CURVES - 1)];
    unsigned i = (phase & 0xffff) >> 9, f = (phase >> 2) & 127;
    return (int)(c[i] + (((int)c[i + 1] - (int)c[i]) * (int)f >> 7));
}

/* The ducked tracks' gain, Q15: unity at DEP 0, the curve itself at DEP 127. */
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

/* Where in its quarter note the sequencer is, Q16: count is the next pulse's number since PLAY (24 a quarter
 * note) and to_next the musical-clock units still to go to it, 0..900,000. */
static inline unsigned sc_quarter_phase(int count, int to_next)
{
    int q = count % 24, frac;
    if (q < 0) q += 24;
    if (to_next < 0) to_next = 0;
    if (to_next > 900000) to_next = 900000;
    frac = 65536 - (int)(((unsigned)to_next * 4772u) >> 16);           /* x 65,536 / 900,000: since the pulse before */
    return (unsigned)((((q + 23) % 24) * 65536 + frac) / 24) & 0xffff;
}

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
