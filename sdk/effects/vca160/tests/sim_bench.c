/* Cycle bench under selsim -profile: fx_vca160 on one track's bus, CALLS times, a fresh noise block each call.
 * -DDEAR: THRS 0, RATI 127, OUT 127, MIX 127, KNEE OVER (the module's dearest; nothing in the loop branches on a
 * value, so it should cost what the defaults cost). -DMOVE: the row's words change every call (THRS, RATI, OUT, MIX
 * by 1 with fraction bits; KNEE flips), so every block runs its lines from new values. -DINITS=n: n calls of
 * fx_vca160_init instead (CALLS 0). The cycles a call are the difference of two builds (sel_bench.sh). */
#include <stdint.h>
#include "fx_vca160.h"

#ifndef CALLS
#define CALLS 300
#endif
#ifndef INITS
#define INITS 0
#endif

static float bus[2 * FX_VCA160_FRAMES];
static struct fx_vca160 st;
static int32_t row[FX_VCA160_WORDS];
volatile float sink;

int test_main(void)
{
    unsigned int seed = 1u;
#ifdef DEAR
    row[0] = 0; row[1] = 127 << 8; row[2] = 127 << 8; row[4] = 127 << 8; row[6] = 127 << 8;
#else
    row[0] = 96 << 8; row[1] = 50 << 8; row[2] = 64 << 8; row[4] = 127 << 8; row[6] = 0;
#endif
    fx_vca160_init(&st, row);
    for (int n = 0; n < CALLS; ++n) {
        for (int i = 0; i < 2 * FX_VCA160_FRAMES; ++i) {
            seed = seed * 1664525u + 1013904223u;
            bus[i] = (float)(int)(seed >> 9) * (1.0f / 4194304.0f) - 1.0f;
        }
#ifdef MOVE
        row[0] = (n & 1) ? 0x0080 : 0x7f40;
        row[1] = (n & 1) ? 0x7f00 : 0x3280;
        row[2] = (n & 1) ? 0x7f10 : 0x0010;
        row[4] = (n & 1) ? 0x7f00 : 0x4000;
        row[6] = (n & 2) ? 0x7f00 : 0;
#endif
        fx_vca160(bus, &st, row);
        sink = bus[5];
    }
    for (int n = 0; n < INITS; ++n) {
        row[0] = n;
        fx_vca160_init(&st, row);
    }
    sink = st.tb;
    return 0;
}
