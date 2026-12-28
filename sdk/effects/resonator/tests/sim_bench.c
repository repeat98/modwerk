/* SPDX-License-Identifier: MIT
 * selsim cycle bench of fx_resonator, by difference: the same program with and without the measured calls, so
 * cycles(with) - cycles(without) is what CALLS calls cost (the call, prologue and epilogue included). Each call gets
 * a fresh block of full-scale noise (CFG 6: silence). Dearest = COLN, BELL (all eight partials live), CHRD MAJ7,
 * DCAY, GAIN, TONE (high-pass) and MIX at 127.
 *   CFG 0  defaults (STRNG, 3 voices, MAJ on A3), steady
 *   CFG 1  dearest, 4 voices, steady              CFG 2  dearest, 1 voice, steady
 *   CFG 3  dearest, 4 voices, PTCH moves every call (a retune each block: four Colundi searches, eight sines)
 *   CFG 4  dearest, 1 voice, PTCH moves every call
 *   CFG 5  note path, SCAL BPMI, BELL, 4 voices, DCAY/GAIN/MIX 127, PTCH moves every call
 *   CFG 6  defaults, silence from the start (every mode at rest: the idle cost)
 * DO_FX: fx_resonator once a call. DO_INIT: fx_resonator_init once a call (on a scratch state). */
#include <stdint.h>
#include "fx_resonator.h"

#ifndef CFG
#define CFG 0
#endif
#ifndef DO_FX
#define DO_FX 0
#endif
#ifndef DO_INIT
#define DO_INIT 0
#endif
#define CALLS 200

static float bus[2 * FX_RESONATOR_FRAMES];
static struct fx_resonator st, scratch;
static int32_t row[16];
volatile float sink;

static void set(int slot, int v) { row[slot] = v << 8; }

int main(void)
{
    unsigned int seed = 1u;
    set(0, 57); set(1, 37); set(2, 64); set(3, 64); set(4, 32); set(5, 64);
    set(6, 0); set(7, 19); set(8, 64); set(9, 0);
    if (CFG >= 1 && CFG <= 4) {
        set(6, 127); set(7, 127); set(1, 55); set(2, 127); set(3, 127); set(4, 127); set(5, 127);
        set(8, (CFG == 2 || CFG == 4) ? 0 : 127);
    } else if (CFG == 5) {
        set(7, 127); set(8, 127); set(9, 127); set(2, 127); set(4, 127); set(5, 127);
    }
    fx_resonator_init(&st, row);
    for (int n = 0; n < CALLS; ++n) {
        for (int i = 0; i < 2 * FX_RESONATOR_FRAMES; ++i) {
            seed = seed * 1664525u + 1013904223u;
            bus[i] = CFG == 6 ? 0.0f : (float)(int)(seed >> 9) * (1.0f / 4194304.0f) - 1.0f;
        }
        if (CFG == 3 || CFG == 4 || CFG == 5)
            set(0, (n & 1) ? 40 : 90);
        if (DO_INIT)
            fx_resonator_init(&scratch, row);
        if (DO_FX)
            fx_resonator(bus, &st, row);
        sink = bus[5];
    }
    sink += scratch.lp;
    return 0;
}
