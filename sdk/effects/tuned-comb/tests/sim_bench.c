/* Cycle bench under selsim -profile: fx_tuned_comb on one track's bus, CALLS times after 20 warm-up calls, a fresh
 * noise block each call. sel.sh runs it at two CALLS and takes the difference, less test_main's own cycles.
 *   -DMODE=0  defaults, MIX 127, knobs held (the solve frozen: the sample loop alone)
 *   -DMODE=1  the dearest setting held (A8 + FINE 127, LP 0, FB 0, MIX 64)
 *   -DMODE=2  the dearest moving: every call a cold change with LP closed (LP 0 <-> 20 with fractions, FB 0 <-> 2,
 *             FINE moving) and MIX gliding (0 <-> 127): the change's gain, two steps and the length, every block
 *   -DMODE=3  fx_tuned_comb_init alone, on a second instance
 * -DSTATE_L2 puts the instances in L2 (as sixteen tracks' 14 KB each must be on the unit) instead of where
 * selcc puts a static. */
#include <stdint.h>
#include "fx_tuned_comb.h"

#ifndef MODE
#define MODE 0
#endif
#ifndef CALLS
#define CALLS 300
#endif

#ifdef STATE_L2
#pragma section("seg_l2_bss")
#endif
static struct fx_tuned_comb st;
#ifdef STATE_L2
#pragma section("seg_l2_bss")
#endif
static struct fx_tuned_comb st2;
static float bus[2 * FX_TUNED_COMB_FRAMES];
static int32_t p[16];
volatile float sink;

int test_main(void)
{
    unsigned int seed = 1u;
    p[0] = 35 << 8; p[1] = 64 << 8; p[2] = 127 << 8; p[3] = 96 << 8; p[5] = 127 << 8;
#if MODE == 1 || MODE == 2
    p[0] = 127 << 8; p[1] = 127 << 8; p[2] = 0; p[3] = 0; p[5] = 64 << 8;
#endif
    fx_tuned_comb_init(&st, p);
    for (int n = 0; n < 20 + CALLS; ++n) {
        for (int i = 0; i < 2 * FX_TUNED_COMB_FRAMES; ++i) {
            seed = seed * 1664525u + 1013904223u;
            bus[i] = (float)(int)(seed >> 9) * (1.0f / 8388608.0f) - 0.25f;
        }
#if MODE == 2
        p[1] = (100 << 8) + (n & 255) * 27;
        p[2] = (n & 1) ? (20 << 8) + (n & 127) : (n & 63);
        p[3] = (n & 1) ? 2 << 8 : (n & 31);
        p[5] = (n & 1) ? 127 << 8 : 0;
#endif
#if MODE == 3
        fx_tuned_comb_init(&st2, p);
#else
        fx_tuned_comb(bus, &st, p);
#endif
        sink = bus[5];
    }
    return 0;
}
