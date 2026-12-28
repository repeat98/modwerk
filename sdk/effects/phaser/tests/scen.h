/* The scenarios the Selache build is checked on, shared by gen_vectors.c (host gcc, writes the expected output)
 * and sim_main.c (selcc, run in selsim): the same input, the same settings, block by block. */
#ifndef SCEN_H
#define SCEN_H

#include <stdint.h>
#include "fx_phaser.h"

#define SCEN_COUNT 5
#define SCEN_BLOCKS 48

static const char *const scen_name[SCEN_COUNT] = {
    "defaults (4 st), noise 0.25",
    "dearest (12 st, FB +0.79, BEAT 1/16 @133), noise 0.1",
    "12 st, FB -0.8, CENT 0, DEP 127, SPD 127, noise 0.1",
    "knob moves + STGS changes at blocks 16 and 32, impulses",
    "all values 0 (MIX 0: exactly dry), noise 0.7",
};

/* noise in -amp .. amp, built from integers so both compilers produce the same floats */
static float scen_noise(uint32_t *x, float amp)
{
    *x = (*x * 1103515245u + 12345u) & 0x7fffffffu;
    return (float)((int32_t)(*x >> 8) - 4194304) * (amp * 2.384185791015625e-07f);
}

static void scen_set(struct fx_phaser *s, const int *v)
{
    for (int i = 0; i < 12; ++i)
        if (v[i] >= 0)
            fx_phaser_set(s, i, v[i]);
}

/* The settings before block `blk` of scenario `k`. */
static void scen_apply(struct fx_phaser *s, int k, int blk)
{
    static const int def[12] = { 40, 80, 64, 64, 127, 0, 0, 0, 0, 0, 0, 0 };
    static const int dear[12] = { 127, 127, 127, 127, 127, 0, 127, 0, 127, 0, 0, 0 };
    static const int neg[12] = { 127, 127, 0, 0, 127, 0, 127, 0, 0, -1, -1, -1 };
    static const int mv1[12] = { 90, 127, 20, 100, 60, -1, 64, -1, -1, -1, -1, -1 };
    static const int mv2[12] = { 10, 0, 127, 0, 127, -1, 127, -1, 64, -1, -1, -1 };
    static const int zero[12] = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 };
    if (blk == 0) {
        fx_phaser_init(s);
        scen_set(s, k == 1 ? dear : k == 2 ? neg : k == 4 ? zero : def);
        if (k == 1) fx_phaser_tempo(s, 133.0f);
    }
    if (k == 3 && blk == 16) scen_set(s, mv1);
    if (k == 3 && blk == 32) scen_set(s, mv2);
}

/* Block `blk` of scenario `k`'s input into bus; x is the noise state (start at 1). */
static void scen_input(float *bus, int k, int blk, uint32_t *x)
{
    const float amp = k == 0 ? 0.25f : k == 4 ? 0.7f : 0.1f;
    for (int i = 0; i < 64; ++i) {
        if (k == 3)
            bus[i] = (i & 31) == 3 && (blk % 6) == 0 ? (i < 32 ? 0.5f : -0.25f) : 0.0f;
        else
            bus[i] = scen_noise(x, amp);
    }
}

#endif
