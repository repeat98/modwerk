/* SPDX-License-Identifier: MIT */
/* The same test vectors through fx_lofi2 in selsim and on the host: a hash of every block's 64 output words,
 * the words themselves for each case's first and last block, and a hash of the whole run.
 * Host: gcc -DHOST_MAIN sim_test.c fx_lofi2.c. SHARC: test_main under Selache's xtest main.c.
 * The signals are made here with integer and float arithmetic both machines do alike (no library calls). */
#include <stdio.h>
#include <stdint.h>
#include "fx_lofi2.h"

#define BLOCKS 32
#define NF FX_LOFI2_FRAMES

static struct fx_lofi2 st;
static float bus[2 * NF];
static int32_t row[FX_LOFI2_PARAMS];
static uint32_t seed;
static uint32_t sw_ph, sw_inc;

enum { SIL, IMP, SWEEP, NOISE, BAD };

/* per case: the twelve slots as knob values (-1: the record's initial value), a word added to every slot
 * (the LFO fraction, 0..255), the signal, the level, and automation (1: a new row every block) */
struct config { const char *name; int v[12]; int frac; int sig; float amp; int automate; };
static const struct config configs[] = {
    { "defaults, noise", { -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1 }, 0, NOISE, 0.7f, 0 },
    { "RING LOW FREQ 90 MIX 127 GAIN 64 AMPH 100, sweep", { 90, 127, 64, -1, -1, -1, 0, -1, 0, -1, 100, -1 }, 0, SWEEP, 0.9f, 0 },
    { "RING HIGH FREQ 64 MIX 100 AMPH 20 (fractions), noise", { 64, 100, 0, -1, -1, -1, 127, -1, 20, -1, 20, -1 }, 77, NOISE, 0.8f, 0 },
    { "DOWN LOW FREQ 127 MIX 127 FDBK 127, sweep", { 127, 127, 127, -1, -1, -1, 10, -1, 60, -1, -1, -1 }, 0, SWEEP, 0.9f, 0 },
    { "DOWN HIGH FREQ 64 MIX 127 FDBK 127, noise", { 64, 127, 127, -1, -1, -1, 64, -1, 43, -1, -1, -1 }, 0, NOISE, 0.9f, 0 },
    { "UP LOW FREQ 30 MIX 80, impulse", { 30, 80, 0, -1, -1, -1, 63, -1, 86, -1, -1, -1 }, 0, IMP, 0.9f, 0 },
    { "UP HIGH FREQ 127 MIX 127 FDBK 90 (fractions), sweep", { 127, 127, 90, -1, -1, -1, 100, -1, 127, -1, -1, -1 }, 200, SWEEP, 0.9f, 0 },
    { "SRR 64 BRR 64 LPF 40, noise", { -1, -1, -1, 64, 64, 40, -1, -1, -1, -1, -1, -1 }, 0, NOISE, 0.7f, 0 },
    { "SRR 127 BRR 127 LPF 0, sweep", { -1, -1, -1, 127, 127, 0, -1, -1, -1, -1, -1, -1 }, 0, SWEEP, 0.9f, 0 },
    { "dearest (UP HIGH, all 127, LPF 0), noise", { 127, 127, 127, 127, 127, 0, 127, -1, 127, -1, 127, -1 }, 0, NOISE, 0.9f, 0 },
    { "dearest, silence", { 127, 127, 127, 127, 127, 0, 127, -1, 127, -1, 127, -1 }, 0, SIL, 0.0f, 0 },
    { "dearest, impulse", { 127, 127, 127, 127, 127, 0, 127, -1, 127, -1, 127, -1 }, 0, IMP, 0.9f, 0 },
    { "automated: every slot moves, MODE and RNGE through their zones, noise", { 0 }, 0, NOISE, 0.8f, 1 },
    { "BRR 8 SRR 9 (the step's floor, a slow hold), sweep", { -1, -1, -1, 9, 8, 126, -1, -1, -1, -1, -1, -1 }, 0, SWEEP, 1.0f, 0 },
    { "MODE RING -> DOWN -> UP (the duck), out-of-range words, sweep", { 80, 127, 100, -1, -1, -1, -1, -1, 0, -1, -1, -1 }, 0, SWEEP, 0.9f, 2 },
    { "over range: +-3 noise, RING GAIN 127 and SRR 30 BRR 50", { 64, 127, 127, 30, 50, 60, -1, -1, 0, -1, 0, -1 }, 0, NOISE, 3.0f, 0 },
    { "bad input: noise with a NaN (block 8), +inf (12), -inf (16), 1e30 (20); DOWN FDBK 127 SRR BRR LPF in",
      { 64, 127, 127, 100, 60, 20, 127, -1, 60, -1, -1, -1 }, 0, BAD, 0.5f, 0 },
    { "bad input: the same at the record's initial values (a passthrough)", { -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1 }, 0, BAD, 0.5f, 0 },
};

static const int initial[12] = { 0, 0, 0, 0, 0, 127, 64, 0, 0, 0, 64, 0 };

static float rnd(void)
{
    seed = seed * 1664525u + 1013904223u;
    return (float)(int32_t)seed * (1.0f / 2147483648.0f);
}

/* the sweep: an integer phase whose step grows every sample, through lofi2's own sine shape */
static float sweep(void)
{
    union { uint32_t u; float f; } c;
    sw_ph += sw_inc;
    sw_inc += 3000u;
    c.u = 0x3f800000u | ((sw_ph ^ 0x80000000u) >> 9);
    float p = c.f * 2.0f - 3.0f;
    float a = p < 0.0f ? -p : p;
    float y = 4.0f * p * (1.0f - a);
    float b = y < 0.0f ? -y : y;
    return y * (0.775f + 0.225f * b);
}

static uint32_t bits(float f)
{
    union { float f; uint32_t u; } x;
    x.f = f;
    return x.u;
}

static void make_row(const struct config *k, int c, int b)
{
    for (int i = 0; i < 12; ++i)
        row[i] = ((k->v[i] >= 0 ? k->v[i] : initial[i]) << 8) | (k->v[i] >= 0 ? k->frac : 0);
    for (int i = 12; i < FX_LOFI2_PARAMS; ++i)
        row[i] = 0;
    if (k->automate == 1) {
        for (int i = 0; i < 12; ++i)
            row[i] = (int32_t)(((uint32_t)(b * (37 + 11 * i) + 13 * i + c) * 2654435761u) >> 17);   /* 0..0x7fff */
        row[8] = (b / 6 % 3) * 50 << 8 | (b & 255);
        row[6] = (b / 10 % 2) * 100 << 8;
    } else if (k->automate == 2) {
        row[8] = b < 10 ? 0 : b < 20 ? 64 << 8 : 127 << 8;
        if (b == 5) { row[0] = -5; row[3] = 0x9000; }
        if (b == 6) { row[1] = 0x12345; row[4] = -100000; }
    }
}

int test_main(void)
{
    uint32_t hash = 2166136261u;
    for (int c = 0; c < (int)(sizeof configs / sizeof configs[0]); ++c) {
        const struct config *k = &configs[c];
        seed = 1u + (uint32_t)c;
        sw_ph = 0;
        sw_inc = 400000u;
        make_row(k, c, 0);
        fx_lofi2_init(&st, row);
        printf("case %d %s\n", c, k->name);
        for (int b = 0; b < BLOCKS; ++b) {
            make_row(k, c, b);
            for (int i = 0; i < NF; ++i) {
                float x = 0.0f, y = 0.0f;
                if (k->sig == NOISE || k->sig == BAD) { x = k->amp * rnd(); y = k->amp * rnd(); }
                if (k->sig == BAD && i == 9 && (b == 8 || b == 12 || b == 16 || b == 20)) {
                    union { uint32_t u; float f; } q;
                    q.u = b == 8 ? 0x7fc00000u : b == 12 ? 0x7f800000u : b == 16 ? 0xff800000u : 0x7149f2cau;
                    x = q.f;
                    if (b == 20)
                        y = -q.f;
                }
                else if (k->sig == SWEEP) { x = k->amp * sweep(); y = -0.5f * x; }
                else if (k->sig == IMP && b == 0 && i == 3) { x = k->amp; y = -k->amp; }
                bus[i] = x;
                bus[NF + i] = y;
            }
            fx_lofi2(bus, &st, row);
            /* every word goes into the block's hash and the run's; the words themselves are printed for the
             * first and last block of a case (the UART is slow in selsim: 9 characters a word would take
             * most of an hour) */
            uint32_t bh = 2166136261u;
            for (int i = 0; i < 2 * NF; ++i) {
                uint32_t u = bits(bus[i]);
                if ((u & 0x7f800000u) == 0x7f800000u && (u & 0x7fffffu))
                    u = 0x7fc00000u;            /* a NaN, whatever its sign and payload */
                hash = (hash ^ u) * 16777619u;
                bh = (bh ^ u) * 16777619u;
                if (b == 0 || b == BLOCKS - 1)
                    printf("%08x%c", (unsigned)u, (i & 7) == 7 ? '\n' : ' ');
            }
            printf("block %d %08x\n", b, (unsigned)bh);
        }
    }
    printf("hash %08x\n", (unsigned)hash);
    return 0;
}

#ifdef HOST_MAIN
int main(void)
{
    return test_main();
}
#endif
