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
#define OT_LATE 124                     // frames a voice reaches MAIN later through PRE than through the analog bus
#define OT_RING 128                     // the returns kept: a power of two, at least OT_LATE
#define OT_LAG 4                        // blocks from a level word to the converter words that carry it
#define OT_PAN 11190                    // a voice's gain into PRE, both sides together, Q15

struct ot_io {
    int32_t *rx;                        // this block's receive frames
    int32_t *pre;                       // the PRE and POST pairs in the output slot being written: stock's effect returns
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
    unsigned ring;                      // the next frame of ot_returns
    int routed;                         // the words below are kept, and the board's are trimmed
    uint16_t left[OT_VOICES], right[OT_VOICES];     // stock's own level words
    uint8_t off;                        // and its mask
};

// A trim's gain, 10^(-step/40), Q15; the level word's part that gives it, Q15; and the gain's inverse, Q29. The analog level
// follows the word to the power 1.0705: on a unit, words cut by 6 and 12 dB gave 6.42 and 12.85 dB less (TESTING.md).
static const uint16_t ot_part_tab[OT_STEPS + 1] = {
    32768, 30935, 29205, 27571, 26029, 24573, 23198, 21900, 20675, 19519, 18427, 17396, 16423,
    15504, 14637, 13818, 13045, 12315, 11627, 10976, 10362, 9783, 9235, 8719, 8231
};
static const uint16_t ot_cut_tab[OT_STEPS + 1] = {
    32768, 31052, 29427, 27886, 26426, 25043, 23732, 22489, 21312, 20196, 19139, 18137, 17187,
    16287, 15435, 14627, 13861, 13135, 12448, 11796, 11178, 10593, 10039, 9513, 9015
};
static const int32_t ot_up_tab[OT_STEPS + 1] = {
    536870912, 568682513, 602379071, 638072275, 675880434, 715928867, 758350320, 803285401, 850883054,
    901301044, 954706489, 1011276405, 1071198299, 1134670788, 1201904259, 1273121564, 1348558759, 1428465889,
    1513107815, 1602765089, 1697734891, 1798332008, 1904889879, 2017761700, 2137321597
};

static inline int ot_down(const uint16_t *tab, int pos)     // Q15
{
    int i = pos >> 8, f = pos & 255;
    return f ? tab[i] - (((tab[i] - tab[i + 1]) * f) >> 8) : tab[i];
}

static inline int ot_part(int pos) { return ot_down(ot_part_tab, pos); }
static inline int ot_cut(int pos) { return ot_down(ot_cut_tab, pos); }

static inline int32_t ot_up(int pos)    // Q29
{
    int i = pos >> 8, f = pos & 255;
    return f ? ot_up_tab[i] + ((ot_up_tab[i + 1] - ot_up_tab[i]) >> 8) * f : ot_up_tab[i];
}

// The three loops over a block's 32 frames, saturating: mix.s on the ColdFire, the same arithmetic in C on a computer.
#ifdef MW_DSP_HOST
static inline int32_t ot_sat(int64_t x) { return x > MW_QMAX ? MW_QMAX : x < MW_QMIN ? MW_QMIN : (int32_t)x; }
static inline int64_t ot_mul(int32_t a, int32_t b) { return ((int64_t)a * b) >> 23; }  // 8 bits below Q31, as the EMAC

static void ot_restore(int32_t *q, int32_t r)
{
    int n;
    for (n = 0; n < OT_FRAMES; n++, q += OT_RX_WORDS)
        *q = ot_sat(((int64_t)*q * 256 + 3 * ot_mul(*q, r)) >> 8);
}

static void ot_feed(const int32_t *rx, const int32_t *gain, int *delay, int *reverb)
{
    int n, p, i;
    for (n = 0; n < OT_FRAMES; n++, rx += OT_RX_WORDS)
        for (i = 0; i < 4; i++) {
            int *to = (i < 2 ? delay : reverb) + n * 2 + (i & 1);
            int64_t sum = (int64_t)*to * 256;
            for (p = 0; p < OT_VOICES; p++)
                sum += ot_mul(rx[p], gain[p * 4 + i]);
            *to = ot_sat(sum >> 8);
        }
}

static void ot_main(const int32_t *rx, const int32_t *gain, int32_t *pre)
{
    int n, p, i;
    for (n = 0; n < OT_FRAMES; n++, rx += OT_RX_WORDS, pre += OT_TX_WORDS)
        for (i = 0; i < 2; i++) {
            int64_t sum = (int64_t)(int32_t)((uint32_t)pre[i] << 8) * 256;
            for (p = 0; p < OT_VOICES; p++)
                sum += ot_mul(rx[p], gain[p * 2 + i]);
            pre[i] = (int32_t)((uint32_t)ot_sat(sum >> 8) >> 8);
        }
}
#define OT_SATURATE(old) ((void)(old))
#define OT_AS_BEFORE(old) ((void)(old))
#else
void ot_restore(int32_t *q, int32_t r);
void ot_feed(const int32_t *rx, const int32_t *gain, int *delay, int *reverb);
void ot_main(const int32_t *rx, const int32_t *gain, int32_t *pre);
#define OT_SATURATE(old) __asm__ volatile ("move.l %%macsr,%0\n\tmove.l #0xa0,%%macsr" : "=d"(old))
#define OT_AS_BEFORE(old) __asm__ volatile ("move.l %0,%%macsr" : : "d"(old))
#endif

// The effect returns, PRE L R and POST L R: always kept, and sent OT_LATE frames late while the voices are, so an effect
// keeps its distance from the drum it belongs to.
static int32_t ot_returns[OT_RING * 4] __attribute__((aligned(16)));

static void ot_late(unsigned at, int32_t *pre, int late)
{
    int n;
    for (n = 0; n < OT_FRAMES; n++, pre += OT_TX_WORDS) {
        const int32_t *from = ot_returns + ((at + n + OT_RING - OT_LATE) & (OT_RING - 1)) * 4;
        int32_t *to = ot_returns + ((at + n) & (OT_RING - 1)) * 4, a = pre[0], b = pre[1], c = pre[2], d = pre[3];
        if (late) {
            pre[0] = from[0];
            pre[1] = from[1];
            pre[2] = from[2];
            pre[3] = from[3];
        }
        to[0] = a;
        to[1] = b;
        to[2] = c;
        to[3] = d;
    }
}

// want: each physical voice's trim in steps, 0 to OT_STEPS.
static void ot_block(struct ot_state *s, const struct ot_io *io, const volatile uint8_t *want, int *delay, int *reverb)
{
    static const uint8_t off_bit[OT_VOICES] = { 3, 2, 1, 0, 4, 5, 6, 7 };
    // By receive slot, with the two words the loops read past the end: into PRE (L R), and into the sends (delay L R,
    // reverb L R).
    static int32_t mix[OT_VOICES * 2 + 2] __attribute__((aligned(16))), send[OT_VOICES * 4 + 2] __attribute__((aligned(16)));
    int p, n, busy = 0;
    int32_t sends = 0;
    unsigned mask, macsr = 0;

    for (p = 0; p < OT_VOICES; p++) {
        busy |= want[p] | s->pos[p];
        for (n = 0; n < OT_LAG; n++)
            busy |= s->past[p][n];
    }
    ot_late(s->ring, io->pre, busy);
    s->ring = (s->ring + OT_FRAMES) & (OT_RING - 1);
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
    OT_SATURATE(macsr);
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
            // The restored voice is up times the word: once, and three times a third of up - 1. The sends missed the
            // part of it that the trim took off.
            int32_t lost = (32768 - ot_part(then)) << 16;
            ot_restore(io->rx + OT_RX_VOICE + slot, (int32_t)((uint32_t)(ot_up(then) - (1 << 29)) / 3 * 4));
            for (n = 0; n < 4; n++)
                sends |= send[slot * 4 + n] = qmul(io->gain[(n & 2) * 8 + slot * 2 + (n & 1)], lost);
        } else
            for (n = 0; n < 4; n++)
                send[slot * 4 + n] = 0;
        if (!(mask >> off_bit[p] & 1) && (wl | wr)) {   // on the main bus in stock's routing
            // Two slots read hot against their share of MAIN: 5 by 0.85 dB (rytm-mods-src, compressor-hardware.md), 6 by
            // 0.53 dB (Voice DAC). The author's unit reads 0.81 and 0.51 (TESTING.md).
            int g = slot == 5 ? 10147 : slot == 6 ? 10527 : OT_PAN, l = (int)((unsigned)g * wl / (wl + wr));
            mix[slot * 2] = -(l << 16);    // PRE is inverted against the analog bus
            mix[slot * 2 + 1] = -((g - l) << 16);
        } else
            mix[slot * 2] = mix[slot * 2 + 1] = 0;
        if (pos < target)
            s->pos[p] = target - pos > OT_SLEW ? pos + OT_SLEW : target;
        else if (pos > target)
            s->pos[p] = pos - target > OT_SLEW ? pos - OT_SLEW : target;
    }
    s->at = (s->at + 1) & (OT_LAG - 1);

    if (sends)
        ot_feed(io->rx + OT_RX_VOICE, send, delay, reverb);
    ot_main(io->rx + OT_RX_VOICE, mix, io->pre);
    OT_AS_BEFORE(macsr);
}

#endif
