/* SPDX-License-Identifier: MIT
 * selsim cycle bench of fx_vibrato_run, by difference: the same program with and without the measured calls,
 * so cycles(with) - cycles(without) is what CALLS calls cost (the call, prologue and epilogue included).
 * CFG 0: defaults (SINE, SPD 80, DEP 48, SLEW 0, WID 0, MIX 127)
 * CFG 1-4: SINE, TRI, SQR, RND with every main value at 127 and MIX 64, static
 * CFG 5: RND, every word moving every call (an LFO's fractions on SPD, DEP, SLEW, WID, MIX): both glides
 *        move, SLEW's reciprocal runs every knot, MIX's run never snaps, a draw pair each half cycle
 * CFG 6: SHP stepping through the four shapes every 8 calls (the duck, the switch block), words moving
 * CFG 7: SQR with every main value at 127 and MIX 127 (as on a send)
 * DO_FX: fx_vibrato_run once a call. DO_START: fx_vibrato_start once a call (on a scratch state).
 * The states sit in L2 (seg_l2_bss) as the repository's build places a block this size; STATE_L1 leaves them in
 * the default section (L1), as the first bench did. The bus stays in L1 (the dispatcher hands the stock bus). */
#include "fx_vibrato.h"

#ifndef CFG
#define CFG 0
#endif
#ifndef DO_FX
#define DO_FX 0
#endif
#ifndef DO_START
#define DO_START 0
#endif
#define CALLS 200

static float bus[2 * FX_VIBRATO_FRAMES];
#ifndef STATE_L1
#pragma section("seg_l2_bss")
#endif
static struct fx_vibrato st;
#ifndef STATE_L1
#pragma section("seg_l2_bss")
#endif
static struct fx_vibrato scratch;
static int32_t row[16];
volatile float sink;

int main(void)
{
    unsigned int seed = 1u;
    static const int shp[8] = { 0, 0, 1, 2, 3, 3, 0, 2 };
    for (int i = 0; i < 16; ++i)
        row[i] = 0;
    if (CFG == 0) {
        row[0] = 80 << 8; row[1] = 48 << 8; row[5] = 127 << 8;
    } else {
        row[0] = row[1] = row[2] = row[3] = 127 << 8; row[5] = (CFG == 7 ? 127 : 64) << 8;
    }
    row[6] = shp[CFG] << 13;
    fx_vibrato_start(&st, row);
    for (int n = 0; n < CALLS; ++n) {
        for (int i = 0; i < 2 * FX_VIBRATO_FRAMES; ++i) {
            seed = seed * 1664525u + 1013904223u;
            bus[i] = (float)(int)(seed >> 9) * (1.0f / 4194304.0f) - 1.0f;
        }
        if (CFG == 5 || CFG == 6) {
            int32_t f = (int32_t)((seed >> 3) & 0x1fff);   /* moving fractions, 0 .. 31.99 knob steps */
            row[0] = 90 << 8 | f; row[1] = 100 << 8 | (f >> 1); row[2] = 120 << 8 | (f & 255);
            row[3] = 64 << 8 | f; row[5] = 64 << 8 | f;
            if (CFG == 6)
                row[6] = ((n >> 3) & 3) << 13;
        }
        if (DO_START)
            fx_vibrato_start(&scratch, row);
        if (DO_FX)
            fx_vibrato_run(bus, &st, row);
        sink = bus[3];
    }
    sink += scratch.mi;
    return 0;
}
