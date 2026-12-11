/* SPDX-License-Identifier: MIT
 * Phaser 4-12 for the Digitakt II's sound chip, in C: see fx_phaser.h for the values, the memory and the origin.
 *
 * Per 32-sample block: the four glided values (CENT, DEP, FB, MIX) snap to their targets when within 2^-17, then
 * per sample they move a step towards them (FX_PHASER_GLIDE, the Octatrack's 1/64 at 44.1 kHz carried to 48 kHz),
 * the sweep's phase advances, and the coefficient is read from the 17-point table at
 * x = clamp(DEP (|phase| - 1/2) + CENT, 0, 1) with linear interpolation. Both channels then run the chain:
 *
 *   u = in / 2 + FB * (the chain's last output)
 *   each stage: y = z + c u;  z = u - c y;  u = y        (H(z) = (c + z^-1) / (1 + c z^-1))
 *   out = in + MIX (u - in / 2)
 *
 * No divide, no library call and no transcendental anywhere; fx_phaser_init writes the table from code, so the
 * effect has no data of its own outside the struct. Integer-to-float conversions in the sample loop are done by
 * building the float's bits (1.m in [1, 2), minus 1), which selcc compiles to two instructions where a C cast
 * costs five; the clamps are comparisons, not fminf/fmaxf, which selcc spends six instructions on (NaN rules).
 */
#include "fx_phaser.h"
#include "fx_phaser_table.h"

#define FRAMES FX_PHASER_FRAMES

/* 2^-17: the Octatrack's snap, 64 LSB of a 24-bit word */
#define SNAP 7.62939453125e-06f
/* the largest x below 1 on the Octatrack's 2^-23 grid, so 1 + x stays below 2 */
#define X_MAX 0.99999988079071044921875f
/* FREE: (16 + 3000 (v/128)^2) units of 2^-24 a cycle a sample at 44.1 kHz (engine.asm), in 2^-32 at FX_PHASER_FS */
#define FREE_SCALE (256.0f * 44100.0f / (float)FX_PHASER_FS)
/* BEAT: 2^32 / (60 fs) / 32 a sample per BPM, times 2^(SPD / 16): one cycle in 2^(5 - SPD/16) quarter notes.
 * Float arithmetic: selcc folds float constants but calls a library divide for double ones. */
#define BEAT_K (4294967296.0f / (60.0f * (float)FX_PHASER_FS) / 32.0f)

#define ONE_BITS 0x3f800000u   /* 1.0f */

enum { CENT, DEP, FB, MIX };

union fx_phaser_bits { float f; uint32_t u; };

/* x in [0, 1) as table position: its segment j (0..15) and the coefficient read between its two ends.
 * f = 1 + x carries x on the 2^-23 grid in its mantissa: the top four bits are j, the rest the fraction. */
#define COEFFICIENT(x, c) do {                                                         \
        union fx_phaser_bits b_, r_;                                                   \
        float x_ = (x);                                                                \
        x_ = x_ > 0.0f ? x_ : 0.0f;                                                    \
        x_ = x_ < X_MAX ? x_ : X_MAX;                                                  \
        b_.f = x_ + 1.0f;                                                              \
        const uint32_t j_ = (b_.u >> 19) & 15u;                                        \
        r_.u = ONE_BITS | ((b_.u << 4) & 0x7fffffu);                                   \
        const float *e_ = tab[j_];                                                     \
        (c) = e_[0] + (r_.f - 1.0f) * e_[1];                                           \
    } while (0)

/* The triangle's |phase| - 1/2, in -1/2 .. 1/2: |phase| from the phase word's bits as 1.m, minus 1.5. */
#define TRIANGLE(ph, t) do {                                                           \
        union fx_phaser_bits a_;                                                       \
        const uint32_t p_ = (ph);                                                      \
        a_.u = ONE_BITS | ((p_ ^ (uint32_t)((int32_t)p_ >> 31)) >> 8);                 \
        (t) = a_.f - 1.5f;                                                             \
    } while (0)

#pragma section("seg_l2_swco")
static void phaser_rate(struct fx_phaser *s)
{
    const int v = s->value[0];
    float inc;
    if (s->value[8] >= 64)
        inc = s->bpm * BEAT_K * (float)(1 << (v >> 4));
    else
        inc = (16.0f + (float)(v * v) * (3000.0f / 16384.0f)) * FREE_SCALE;
    s->inc = (uint32_t)(int32_t)(inc + 0.5f);
}

#pragma section("seg_l2_swco")
void fx_phaser_tempo(struct fx_phaser *s, float bpm)
{
    if (!(bpm >= 30.0f))
        bpm = 120.0f;
    else if (bpm > 300.0f)
        bpm = 300.0f;
    s->bpm = bpm;
    phaser_rate(s);
}

#pragma section("seg_l2_swco")
void fx_phaser_set(struct fx_phaser *s, int index, int value)
{
    if (index < 0 || index >= FX_PHASER_VALUES)
        return;
    value = value < 0 ? 0 : value > 127 ? 127 : value;
    s->value[index] = (uint8_t)value;
    switch (index) {
    case 0: /* SPD */
    case 8: /* SYNC */
        phaser_rate(s);
        break;
    case 1: /* DEP */
        s->target[DEP] = (float)value * (1.0f / 128.0f);
        break;
    case 2: /* FB: (v - 64) / 64 of 0.8 */
        s->target[FB] = (float)(value - 64) * (0.8f / 64.0f);
        break;
    case 3: /* CENT */
        s->target[CENT] = (float)value * (1.0f / 128.0f);
        break;
    case 4: /* MIX: 127 is the whole of it */
        s->target[MIX] = value >= 127 ? 1.0f : (float)value * (1.0f / 128.0f);
        break;
    case 6: { /* STGS: a change starts the chain from silence */
        const int zone = value >> 5;
        const int n = zone < 3 ? 4 + 2 * zone : 12;
        if (n != s->stages) {
            s->stages = n;
            for (int k = 0; k < FX_PHASER_MAX_STAGES; ++k) {
                s->z[0][k] = 0.0f;
                s->z[1][k] = 0.0f;
            }
            s->fbz[0] = 0.0f;
            s->fbz[1] = 0.0f;
        }
        break;
    }
    default:
        break;
    }
}

#pragma section("seg_l2_swco")
void fx_phaser_init(struct fx_phaser *s)
{
    uint8_t *b = (uint8_t *)s;
    for (unsigned int k = 0; k < sizeof *s; ++k)
        b[k] = 0;
    FX_PHASER_TABLE_INIT(s->tab);
    s->bpm = 120.0f;
    s->stages = 4;
    s->fresh = 1;
    fx_phaser_set(s, 0, 40);
    fx_phaser_set(s, 1, 80);
    fx_phaser_set(s, 2, 64);
    fx_phaser_set(s, 3, 64);
    fx_phaser_set(s, 4, 127);
    fx_phaser_set(s, 6, 0);
    fx_phaser_set(s, 8, 0);
}

#pragma section("seg_l2_swco")
void fx_phaser(float *bus, struct fx_phaser *s)
{
    float cb[FRAMES], fbk[FRAMES], mix[FRAMES];
    float *run = s->run;
    const float *target = s->target;
    float (*const tab)[2] = s->tab;
    const uint32_t inc = s->inc;
    uint32_t ph = s->phase;
    int k, i;

    if (s->fresh) {
        for (k = 0; k < 4; ++k)
            run[k] = target[k];
        s->fresh = 0;
    }
    k = 0;
    for (i = 0; i < 4; ++i) {
        const float d = target[i] - run[i];
        if (d < SNAP && d > -SNAP)
            run[i] = target[i];
        else
            k = 1;
    }

    /* the sweep (and the glides, while any value moves), shared by both channels */
    if (k) {
        float cent = run[CENT], dep = run[DEP], fb = run[FB], mx = run[MIX];
        const float tc = target[CENT], td = target[DEP], tf = target[FB], tm = target[MIX];
        for (i = 0; i < FRAMES; ++i) {
            float t;
            cent += FX_PHASER_GLIDE * (tc - cent);
            dep += FX_PHASER_GLIDE * (td - dep);
            fb += FX_PHASER_GLIDE * (tf - fb);
            mx += FX_PHASER_GLIDE * (tm - mx);
            ph += inc;
            TRIANGLE(ph, t);
            COEFFICIENT(t * dep + cent, cb[i]);
            fbk[i] = fb;
            mix[i] = mx;
        }
        run[CENT] = cent;
        run[DEP] = dep;
        run[FB] = fb;
        run[MIX] = mx;
    } else {
        const float cent = run[CENT], dep = run[DEP], fb = run[FB], mx = run[MIX];
        for (i = 0; i < FRAMES; ++i) {
            float t;
            ph += inc;
            TRIANGLE(ph, t);
            COEFFICIENT(t * dep + cent, cb[i]);
            fbk[i] = fb;
            mix[i] = mx;
        }
    }
    s->phase = ph;

    /* the chain, both channels side by side. A stage's c y is the next stage's c u, so each stage takes one
     * product a channel: p = c u;  y = z + p;  q = c y;  z = u - q;  then u = y, p = q. */
    {
        float *left = bus, *right = bus + FRAMES;
        float *zl = s->z[0], *zr = s->z[1];
        float fl = s->fbz[0], fr = s->fbz[1];
        const int n = s->stages;
        for (i = 0; i < FRAMES; ++i) {
            const float c = cb[i], inl = left[i], inr = right[i];
            float ul = 0.5f * inl + fl * fbk[i];
            float ur = 0.5f * inr + fr * fbk[i];
            float pl = ul * c, pr = ur * c;
            for (k = 0; k < n; ++k) {
                const float yl = zl[k] + pl;
                const float yr = zr[k] + pr;
                pl = yl * c;
                pr = yr * c;
                zl[k] = ul - pl;
                zr[k] = ur - pr;
                ul = yl;
                ur = yr;
            }
            fl = ul;
            fr = ur;
            left[i] = inl + (ul - 0.5f * inl) * mix[i];
            right[i] = inr + (ur - 0.5f * inr) * mix[i];
        }
        s->fbz[0] = fl;
        s->fbz[1] = fr;
    }
}
