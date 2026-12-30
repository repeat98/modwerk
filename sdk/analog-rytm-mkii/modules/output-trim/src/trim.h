// SPDX-License-Identifier: GPL-3.0-or-later
// Output Trim's audio block, kept apart from OS 1.74's addresses so tests/host_test.c runs the same C on a computer.
//
// A drum's rear output and its way into the main mix share one level control on the analog board, so a trimmed voice
// is turned down there and turned up again digitally:
//   1. its two level words are scaled down (its rear output gets quieter);
//   2. its converter words, which carry that lower level, are scaled back up where they lie, so what reads them
//      later in the block or in the next one sees the voice as it was;
//   3. what step 2 added goes into the delay and reverb sends too, which stock has already mixed;
//   4. while any voice is trimmed every voice leaves the analog main bus and joins the PRE return pair, all of them,
//      so they stay in time with each other.
// With every trim at 0 dB nothing is written at all.
// While OS 1.74 holds its audio engine it runs this block but writes no level words and no mask, so the words found
// there are this module's own: the block then starts from the stock words it kept.
#ifndef OUTPUT_TRIM_H
#define OUTPUT_TRIM_H

#include <stdint.h>
#include "modwerk/dsp.h"

#define OT_VOICES 8
#define OT_FRAMES 32
#define OT_RX_WORDS 12                  // a receive frame: MAIN L R, the eight voices, AUDIO IN L R
#define OT_RX_VOICE 2
#define OT_TX_WORDS 16
#define OT_STEPS 24                     // 0.5 dB each: 0 to -12 dB
#define OT_POS 256                      // a position's units a step
#define OT_SLEW 64                      // the most a trim moves in a block: 0.125 dB, so 12 dB takes 64 ms
#define OT_LAG 4                        // blocks from a level word to the converter words that carry it
#define OT_PAN 11300                    // a voice's gain into PRE, both sides together, Q15

struct ot_io {
    volatile int32_t *rx;               // this block's receive frames
    volatile int32_t *pre;              // the PRE pair in the output slot being written
    volatile uint16_t *left, *right;    // the level words, a physical voice each
    volatile uint8_t *off;              // the main-disable mask
    const volatile int32_t *slot;       // physical voice -> receive slot
    const volatile int32_t *gain;       // the send mixer's gains, Q31: [send][slot][side]
    const volatile int32_t *held;       // OS 1.74's audio hold, not 0 while it is on
};

struct ot_state {
    int pos[OT_VOICES];                 // where each trim is now, on its way to its knob
    int16_t past[OT_VOICES][OT_LAG];    // and where it was in the last blocks
    unsigned at;
    int routed;                         // the words below are kept, and the board's are trimmed
    uint16_t left[OT_VOICES], right[OT_VOICES];     // stock's own level words
    uint8_t off;                        // and its mask
};

// 10^(-step/40), Q15, and its inverse, Q29.
static const uint16_t ot_cut_tab[OT_STEPS + 1] = {
    32768, 30935, 29205, 27571, 26029, 24573, 23198, 21900, 20675, 19519, 18427, 17396, 16423,
    15504, 14637, 13818, 13045, 12315, 11627, 10976, 10362, 9783, 9235, 8719, 8231
};
static const int32_t ot_up_tab[OT_STEPS + 1] = {
    536870912, 568682513, 602379071, 638072275, 675880434, 715928867, 758350320, 803285401, 850883054,
    901301044, 954706489, 1011276405, 1071198299, 1134670788, 1201904259, 1273121564, 1348558759, 1428465889,
    1513107815, 1602765089, 1697734891, 1798332008, 1904889879, 2017761700, 2137321597
};

static inline int ot_cut(int pos)       // Q15
{
    int i = pos >> 8, f = pos & 255;
    return f ? ot_cut_tab[i] - (((ot_cut_tab[i] - ot_cut_tab[i + 1]) * f) >> 8) : ot_cut_tab[i];
}

static inline int32_t ot_up(int pos)    // Q29
{
    int i = pos >> 8, f = pos & 255;
    return f ? ot_up_tab[i] + ((ot_up_tab[i + 1] - ot_up_tab[i]) >> 8) * f : ot_up_tab[i];
}

// One converter word into two or four sums, and two sums read out, Q31. On the ColdFire the sums are ACC0 to ACC3: the
// base hands them over clear and clears them after the hook (elekloader/base/fxsends.s).
#ifdef MW_DSP_HOST
static int64_t ot_acc[4];
static inline void ot_mac2(int32_t y, int32_t l, int32_t r) { ot_acc[0] += (int64_t)y * l; ot_acc[1] += (int64_t)y * r; }
static inline void ot_mac4(int32_t y, const int32_t *g)
{
    int i;
    for (i = 0; i < 4; i++) ot_acc[i] += (int64_t)y * g[i];
}
static inline void ot_read(int i, int32_t *l, int32_t *r)
{
    *l = (int32_t)(ot_acc[i] >> 31);
    *r = (int32_t)(ot_acc[i + 1] >> 31);
    ot_acc[i] = ot_acc[i + 1] = 0;
}
static inline void ot_sums(int32_t *l, int32_t *r) { ot_read(0, l, r); }
static inline void ot_sums23(int32_t *l, int32_t *r) { ot_read(2, l, r); }
#else
static inline __attribute__((always_inline)) void ot_mac2(int32_t y, int32_t l, int32_t r)
{
    __asm__ volatile ("mac.l %0,%1,%%acc0\n\tmac.l %0,%2,%%acc1" : : "r"(y), "r"(l), "r"(r));
}
static inline __attribute__((always_inline)) void ot_sums(int32_t *l, int32_t *r)
{
    int32_t a, b;
    __asm__ volatile ("movclr.l %%acc0,%0\n\tmovclr.l %%acc1,%1" : "=r"(a), "=r"(b));
    *l = a;
    *r = b;
}
static inline __attribute__((always_inline)) void ot_mac4(int32_t y, const int32_t *g)
{
    int32_t a = g[0], b = g[1], c = g[2], d = g[3];
    __asm__ volatile ("mac.l %0,%1,%%acc0\n\tmac.l %0,%2,%%acc1\n\tmac.l %0,%3,%%acc2\n\tmac.l %0,%4,%%acc3"
                      : : "r"(y), "r"(a), "r"(b), "r"(c), "r"(d));
}
static inline __attribute__((always_inline)) void ot_sums23(int32_t *l, int32_t *r)
{
    int32_t a, b;
    __asm__ volatile ("movclr.l %%acc2,%0\n\tmovclr.l %%acc3,%1" : "=r"(a), "=r"(b));
    *l = a;
    *r = b;
}
#endif

// want: each physical voice's trim in steps, 0 to OT_STEPS.
static void ot_block(struct ot_state *s, const struct ot_io *io, const volatile uint8_t *want, int *delay, int *reverb)
{
    static const uint8_t off_bit[OT_VOICES] = { 3, 2, 1, 0, 4, 5, 6, 7 };
    static int32_t mix[OT_VOICES * 2] __attribute__((aligned(16)));     // by receive slot: into PRE, left and right
    static struct { int32_t g[4]; int word; } send[OT_VOICES] __attribute__((aligned(16)));    // delay L R, reverb L R
    int p, n, busy = 0, sends = 0;
    unsigned mask;

    for (p = 0; p < OT_VOICES; p++) {
        busy |= want[p] | s->pos[p];
        for (n = 0; n < OT_LAG; n++)
            busy |= s->past[p][n];
    }
    if (!busy) {
        if (s->routed && *io->held) {   // stock will not write its words back before the hold ends
            for (p = 0; p < OT_VOICES; p++) {
                io->left[p] = s->left[p];
                io->right[p] = s->right[p];
            }
            *io->off = s->off;
        }
        s->routed = 0;
        return;
    }
    if (!s->routed || !*io->held) {
        for (p = 0; p < OT_VOICES; p++) {
            s->left[p] = io->left[p];
            s->right[p] = io->right[p];
        }
        s->off = *io->off;
    }
    s->routed = 1;

    mask = s->off;
    *io->off = 0xff;
    for (p = 0; p < OT_VOICES; p++) {
        unsigned wl = s->left[p], wr = s->right[p];
        int slot = io->slot[p] & 7, target = (want[p] > OT_STEPS ? OT_STEPS : want[p]) * OT_POS, pos = s->pos[p];
        int then = s->past[p][s->at];   // the trim these converter words were made with

        s->past[p][s->at] = (int16_t)pos;
        if (pos || *io->held) {
            unsigned cut = (unsigned)ot_cut(pos);
            io->left[p] = (uint16_t)((wl * cut) >> 15);
            io->right[p] = (uint16_t)((wr * cut) >> 15);
        }
        if (then) {
            int32_t up = ot_up(then), lost = (32768 - ot_cut(then)) << 16, any = 0;
            volatile int32_t *q = io->rx + OT_RX_VOICE + slot;
            for (n = 0; n < OT_FRAMES; n++, q += OT_RX_WORDS)
                *q = sshl(qmul(*q, up), 2);
            for (n = 0; n < 4; n++) {   // the part of the restored voice the sends missed, an eighth of it: eight fit
                int32_t g = io->gain[(n & 2) * 8 + slot * 2 + (n & 1)];
                any |= g;
                send[sends].g[n] = qmul(g, lost) >> 3;
            }
            send[sends].word = OT_RX_VOICE + slot;
            sends += any != 0;
        }
        if (!(mask >> off_bit[p] & 1) && (wl | wr)) {   // on the main bus in stock's routing
            // Slots 5 and 6 read 0.85 dB hot against their share of MAIN (rytm-mods-src, compressor-hardware.md).
            int g = slot == 5 || slot == 6 ? 10246 : OT_PAN, l = (int)((unsigned)g * wl / (wl + wr));
            mix[slot * 2] = l << 13;    // an eighth of the Q31 gain: eight full voices still fit
            mix[slot * 2 + 1] = (g - l) << 13;
        } else
            mix[slot * 2] = mix[slot * 2 + 1] = 0;
        if (pos < target)
            s->pos[p] = target - pos > OT_SLEW ? pos + OT_SLEW : target;
        else if (pos > target)
            s->pos[p] = pos - target > OT_SLEW ? pos - OT_SLEW : target;
    }
    s->at = (s->at + 1) & (OT_LAG - 1);

    if (sends)
        for (n = 0; n < OT_FRAMES; n++) {
            const volatile int32_t *rx = io->rx + n * OT_RX_WORDS;
            int32_t dl, dr, rl, rr;
            for (p = 0; p < sends; p++)
                ot_mac4(rx[send[p].word], send[p].g);
            ot_sums(&dl, &dr);
            ot_sums23(&rl, &rr);
            delay[n * 2] = sadd(delay[n * 2], sshl(dl, 3));
            delay[n * 2 + 1] = sadd(delay[n * 2 + 1], sshl(dr, 3));
            reverb[n * 2] = sadd(reverb[n * 2], sshl(rl, 3));
            reverb[n * 2 + 1] = sadd(reverb[n * 2 + 1], sshl(rr, 3));
        }

    for (n = 0; n < OT_FRAMES; n++) {
        const volatile int32_t *rx = io->rx + n * OT_RX_WORDS + OT_RX_VOICE;
        volatile int32_t *pre = io->pre + n * OT_TX_WORDS;
        const int32_t *g = mix;
        int32_t l, r;
        ot_mac2(*rx++, g[0], g[1]);
        ot_mac2(*rx++, g[2], g[3]);
        ot_mac2(*rx++, g[4], g[5]);
        ot_mac2(*rx++, g[6], g[7]);
        ot_mac2(*rx++, g[8], g[9]);
        ot_mac2(*rx++, g[10], g[11]);
        ot_mac2(*rx++, g[12], g[13]);
        ot_mac2(*rx, g[14], g[15]);
        ot_sums(&l, &r);
        // PRE holds 24-bit words, inverted against the analog bus.
        l = (int32_t)((uint32_t)pre[0] << 8) / 256 - l / 32;
        r = (int32_t)((uint32_t)pre[1] << 8) / 256 - r / 32;
        pre[0] = (l > 0x7fffff ? 0x7fffff : l < -0x800000 ? -0x800000 : l) & 0xffffff;
        pre[1] = (r > 0x7fffff ? 0x7fffff : r < -0x800000 ? -0x800000 : r) & 0xffffff;
    }
}

#endif
