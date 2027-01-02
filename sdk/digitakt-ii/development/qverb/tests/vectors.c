/* SPDX-License-Identifier: MIT */
#include "fx_qverb.h"
int putchar(int);
#ifdef SEL_CLK
#pragma section("seg_l2_bss")
static struct fx_qverb s;
static inline unsigned clock_now(void) {
    unsigned t;
    asm volatile("%0 = EMUCLK" : "=r"(t));
    return t;
}
#else
static struct fx_qverb s;
static unsigned clock_now(void) { return 0; }
#endif
static void number(unsigned v) {
    for (int i = 28; i >= 0; i -= 4) putchar("0123456789abcdef"[(v>>i)&15]);
    putchar(' ');
}
static float bus[64];
static int32_t params[16];
static unsigned hash(unsigned v, unsigned word) { return (v ^ word)*16777619u; }
int main(void)
{
    for (int n = START; n < END; ++n) {
        unsigned rng = 43, digest = 2166136261u, peak = 0, warm = 0, total = 0;
        params[0] = ((n * 128 + QV_PROGRAMS - 1) / QV_PROGRAMS) << 8;
        for (int j = 1; j < 5; ++j) params[j] = 64 << 8;
        params[5] = 127 << 8;
        fx_qverb_init(&s, params);
        for (int step = -16; step < BLOCKS; ++step) {
            for (int j = 0; j < 64; ++j) {
                rng = rng * 1664525u + 1013904223u;
                bus[j] = (float)((int32_t)rng >> 10) * (1.0f / 8388608.0f);
            }
            if (step >= BLOCKS/2) {
                for (int j = 1; j < 6; ++j) params[j] = ((step*19+j*37) & 127) << 8;
            }
#ifdef QVERB_SWITCH
            if (step == 12) {
                int next = n + 37;
                if (next >= QV_PROGRAMS) next -= QV_PROGRAMS;
                params[0] = ((next * 128 + QV_PROGRAMS - 1) / QV_PROGRAMS) << 8;
            }
#endif
            unsigned begin = clock_now();
            fx_qverb(bus, &s, params);
            unsigned elapsed = clock_now()-begin;
            if (step >= 0) {
                if (elapsed > peak) peak = elapsed;
                total += elapsed;
            } else if (elapsed > warm) warm = elapsed;
            for (int i = 0; i < 64; ++i) {
                union { float f; unsigned u; } out;
                out.f = bus[i];
                digest = hash(digest, out.u);
            }
            digest = hash(digest, s.voice.a);
            digest = hash(digest, s.voice.residual);
            digest = hash(digest, s.voice.b);
            digest = hash(digest, s.voice.m);
            for (int j = 0; j < 96; ++j) digest = hash(digest, s.voice.code[j]);
        }
        /* Include even long taps that have not yet reached the outputs.
         * Hash outside the timed section, and before clearing for the next run. */
        for (int j = 0; j < QV_RING; ++j) digest = hash(digest, s.ring[j]);
        number(n); number(digest); number(peak); number(warm); number(total);
        putchar('\n');
    }
    return 0;
}
