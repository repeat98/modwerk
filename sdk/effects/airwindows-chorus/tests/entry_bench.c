/* Cost bench through the dispatcher's entries (FX_INIT, FX_ENTRY from the per-effect unit tests/prof.py writes, as
 * sdk/tests/test_effects.py does): one start, then CALLS blocks at the dearest settings (every knob 127, MIX 127) with
 * noise. State in L2 (seg_l2_bss), as the real build places it. -DNOSTART leaves the start out, -DNOFX the blocks' calls (costs by difference);
 * -DFLIP=1 flips RNG 127/0 every other block (the glides move). From the review of the port (problem 1). */
#include <stdint.h>
int putchar(int c);
#ifndef FLIP
#define FLIP 0
#endif
#ifndef CALLS
#define CALLS 40
#endif
typedef void (*fx_process)(float *bus, void *state, const int32_t *params);
typedef void (*fx_start)(void *state, const int32_t *params);
#pragma section("seg_l2_bss")
static uint32_t state[(FX_STATE_BYTES + 3) / 4 + 1];
static float bus[64];
static int32_t params[16];
volatile float sink;
int main(void)
{
    uint32_t seed = 1u;
    for (int i = 0; i < 16; ++i) params[i] = i < 12 ? (127 << 8) | 0x80 : 0;
#ifndef NOSTART
    ((fx_start)FX_INIT)(state, params);
#endif
    for (int n = 0; n < CALLS; ++n) {
        for (int i = 0; i < 64; ++i) { seed = seed * 1664525u + 1013904223u; bus[i] = (float)((int32_t)seed >> 8) * 1.1920928955078125e-7f; }
        if (FLIP && (n & 1)) params[1] ^= 0x7f00;                 /* RNG flips 127/0 every other block: the glides move */
#ifndef NOFX
        ((fx_process)FX_ENTRY)(bus, state, params);
#endif
        sink = bus[3];
    }
    putchar('o'); putchar('k'); putchar('\n');
    return 0;
}
