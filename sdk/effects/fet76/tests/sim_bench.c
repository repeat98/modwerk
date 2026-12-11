/* Cycle bench under selsim: fx_fet76 on one track's bus, CALLS times, a fresh noise block each call.
 * -DDEAR: INPT, OUTP, ATK, REL 127, RATI ALL, MIX 64, REV BLUE (the limiter charging on most samples, both MIX
 * terms live). -DLFO: every word gets a new fraction each call. -DINITS=n: n calls of fx_fet76_init.
 * The cycles are read from selsim -profile (sel_bench.sh). */
#include <stdint.h>
#include "fx_fet76.h"

#ifndef CALLS
#define CALLS 300
#endif
#ifndef INITS
#define INITS 0
#endif

static float bus[2 * FX_FET76_FRAMES];
static struct fx_fet76 st;
#ifdef DEAR
static int32_t row[16] = { 127 << 8, 127 << 8, 127 << 8, 127 << 8, 127 << 8, 64 << 8, 127 << 8 };
#else
static int32_t row[16] = { 64 << 8, 64 << 8, 100 << 8, 64 << 8, 77 << 8, 127 << 8, 0 };
#endif
volatile float sink;
volatile int nsize;

int test_main(void)
{
    unsigned int seed = 1u;
    fx_fet76_init(&st, row);
    for (int n = 0; n < CALLS; ++n) {
        for (int i = 0; i < 2 * FX_FET76_FRAMES; ++i) {
            seed = seed * 1664525u + 1013904223u;
            bus[i] = (float)(int)(seed >> 9) * (1.0f / 4194304.0f) - 1.0f;
        }
#ifdef LFO
        for (int i = 0; i < 4; ++i) row[i] = (row[i] & ~255) | (n & 255);
#endif
        fx_fet76(bus, &st, row);
        sink = bus[5];
    }
    for (int n = 0; n < INITS; ++n) fx_fet76_init(&st, row);
    nsize = sizeof st;
    return 0;
}
