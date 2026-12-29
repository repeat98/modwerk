/* SPDX-License-Identifier: MIT
 * TZ Flanger for the Digitakt II sound chip: see fx_flanger.h for the slots and the memory.
 * Copyright (c) 2026 repeat98, MIT (LICENSE). Ported from sdk/octatrack/modules/flanger (reference.py is the
 * specification). Idea: the FLNG and PHSR modes of Sam Banks' MODULATION in octabam; the design and code
 * are Modwerk's own.
 *
 * One line a channel, read at a fixed reference tap D0 samples back (2.9 ms) and at a swept tap
 *   d = D0 + MAN + DEP * lfo,   lfo ~ sin(pi p) / 4 from the phase p in [-1, 1),
 * linearly interpolated. The swept tap, DC-blocked at 5 Hz, times FB plus the input goes into the line,
 * which saturates at +-1 as the Octatrack's store does. out = ref - h ref + hm sweep, h = MIX / 2,
 * hm = +h (POL POS) or -h (POL NEG): with MAN 0 the sweep passes the reference (through zero).
 *
 * From the Octatrack's 44.1 kHz: every time constant is kept in milliseconds or hertz. The tap positions
 * (D0, MAN, DEP) scale by FS / 44100 (D0 128 -> 139 samples), the sweep's increment by 44100 / FS, the
 * glide's 1/64 a sample becomes 1 - (63/64)^(44100/FS), the DC block's coefficient scales by 44100 / FS.
 * Built with FX_FLANGER_FS 44100 the code is the Octatrack module's timing exactly (the tests use that).
 *
 * No divide, no library call and no inline asm in the sample loop; the coefficients are made in
 * fx_flanger_set. */
#include "fx_flanger.h"

#define FS FX_FLANGER_FS
#define MASK (FX_FLANGER_LINE - 1)
/* the reference tap: 128 samples at 44.1 kHz, 2.9 ms, rounded */
#define D0 ((128 * FS + 22050) / 44100)
#define RATIO ((float)FS / 44100.0f)            /* tap positions in samples, from the Octatrack's */
#define RATE ((float)44100 / (float)FS)          /* phase increments, from the Octatrack's */
#define TWO_M31 4.656612873077393e-10f           /* 2^-31: the phase word to [-1, 1) */
#define LFO_A 0.77499997615814209f               /* 0x633333 / 2^23 */
#define LFO_B 0.89999997615814209f               /* 0x733333 / 2^23 */
#define HPC (0.000712394714355469f * RATE)        /* 5976 / 2^23: 5 Hz at 44.1 kHz */
#if FS == 44100
#define GLIDE 0.015625f                          /* 1/64 */
#elif FS == 48000
#define GLIDE 0.014364540f                       /* 1 - (63/64)^(44100/48000) */
#else
#define GLIDE (0.015625f * RATE)                 /* near enough for other rates */
#endif

#pragma section("seg_l2_swco")
static int32_t clamp127(int v)
{
    return v < 0 ? 0 : v > 127 ? 127 : v;
}

/* The sweep's increment: SPD's cube, or the track's tempo times SYNC's note value. */
#pragma section("seg_l2_swco")
static void rate(struct fx_flanger *s)
{
    float inc;
    if (s->sync) {
        /* tempo24 = BPM x 24. The BPM is the tempo the track's steps run at, the project's times the track's speed
         * (3.75 to 600 on the Digitakt II): not above 0 reads as 120, over 600 as 600. (The Octatrack module clamps
         * its tempo word to 30-300 BPM, the project's tempo alone.) */
        float t = s->bpm * 24.0f;
        if (!(t > 0.0f))
            t = 2880.0f;
        if (t > 14400.0f)
            t = 14400.0f;
        /* K: 1/16 is 4432412 (8 Hz at 120 BPM), each longer value half the one before */
        int32_t k = 4432412 >> (8 - s->sync);
        inc = t * (float)k * (1.0f / 16384.0f);
    } else {
        /* (4 v^3 x 3804 + 0x7fffff x 11) / 2^15: 0.029 Hz at 0, 9.8 Hz at 127 */
        float v = (float)s->spd;
        inc = (4.0f * 3804.0f * v * v * v + 92274677.0f) * (1.0f / 32768.0f);
    }
    s->inc = (uint32_t)(int32_t)(inc * RATE + 0.5f);
}

#pragma section("seg_l2_swco")
static void polarity(struct fx_flanger *s)
{
    s->hm_t = s->pol ? -s->h_t : s->h_t;
}

#pragma section("seg_l2_swco")
void fx_flanger_set(struct fx_flanger *s, int index, int value)
{
    int32_t v = clamp127(value);
    float k = (float)v * (1.0f / 128.0f);
    switch (index) {
    case 0:                                     /* SPD */
        s->spd = v;
        rate(s);
        break;
    case 1:                                     /* DEP: 1024 x 0.496 k^2 samples, a quarter of it each way */
        s->dep_t = 1024.0f * 0.49609375f * k * k * RATIO;
        break;
    case 2:                                     /* FB: (k - 1/2) x 1.8 */
        s->fb_t = (k - 0.5f) * 1.79999995231628418f;
        break;
    case 3:                                     /* MAN: 1024 x 0.375 k samples */
        s->man_t = 384.0f * k * RATIO;
        break;
    case 4:                                     /* MIX: h = k x 0x408102 / 2^23, 127 is a half */
        s->mix = v;
        s->h_t = k * 0.50393700599670410f;
        polarity(s);
        break;
    case 6:                                     /* SYNC: nine zones */
        s->sync = (v * 9) >> 7;
        rate(s);
        break;
    case 7:                                     /* POL */
        s->pol = v >= 64;
        polarity(s);
        break;
    default:
        break;
    }
}

#pragma section("seg_l2_swco")
void fx_flanger_tempo(struct fx_flanger *s, float bpm)
{
    s->bpm = bpm;
    rate(s);
}

#pragma section("seg_l2_swco")
void fx_flanger_init(struct fx_flanger *s)
{
    /* Everything zero first, as the Octatrack's init clears its state and line: the glides then rise
     * from 0 to the defaults in the first few milliseconds. */
    float *f = &s->line[0][0];
    for (int i = 0; i < 2 * FX_FLANGER_LINE; ++i)
        f[i] = 0.0f;
    s->dep_t = s->man_t = s->fb_t = s->h_t = s->hm_t = 0.0f;
    s->dep = s->man = s->fb = s->h = s->hm = 0.0f;
    s->lp[0] = s->lp[1] = 0.0f;
    s->phase = 0;
    s->inc = 0;
    s->wp = 0;
    s->spd = s->sync = s->mix = s->pol = 0;
    s->glide = GLIDE;
    s->bpm = 120.0f;
    fx_flanger_set(s, 0, 40);
    fx_flanger_set(s, 1, 64);
    fx_flanger_set(s, 2, 64);
    fx_flanger_set(s, 3, 0);
    fx_flanger_set(s, 4, 127);
    fx_flanger_set(s, 6, 0);
    fx_flanger_set(s, 7, 0);
}


/* selcc's fmaxf/fminf carry a NaN test each and its int-to-float is two conversions and an add, so the loop
 * uses plain compares, the phase's top bits as a float's mantissa, and a 1.5 x 2^23 add for the floor. */
#define ABS(x) ((x) < 0.0f ? -(x) : (x))
#define MAGIC 12582912.0f                        /* 1.5 x 2^23: x + MAGIC - MAGIC rounds x to an integer */

union fx_flanger_bits { uint32_t u; float f; };

#pragma section("seg_l2_swco")
void fx_flanger(float *bus, struct fx_flanger *s)
{
    const float dep_t = s->dep_t, man_t = s->man_t, fb_t = s->fb_t, h_t = s->h_t, hm_t = s->hm_t;
    const float g = s->glide;
    float dep = s->dep, man = s->man, fb = s->fb, h = s->h, hm = s->hm;
    float lp0 = s->lp[0], lp1 = s->lp[1];
    uint32_t phase = s->phase;
    const uint32_t inc = s->inc;
    int32_t wp = s->wp;
    float *l0 = s->line[0], *l1 = s->line[1];
    float *xl = bus, *xr = bus + FX_FLANGER_FRAMES;

    for (int n = 0; n < FX_FLANGER_FRAMES; ++n) {
        dep += (dep_t - dep) * g;
        man += (man_t - man) * g;
        fb += (fb_t - fb) * g;
        h += (h_t - h) * g;
        hm += (hm_t - hm) * g;
        phase += inc;
        /* p = (int32) phase / 2^31: the phase, its sign bit flipped, as the mantissa of a float in [1, 2) */
        union fx_flanger_bits c;
        c.u = 0x3f800000u | ((phase ^ 0x80000000u) >> 9);
        float p = c.f * 2.0f - 3.0f;
        float y = p * (1.0f - ABS(p));
        float lfo = y * (LFO_A + LFO_B * ABS(y));
        float d = lfo * dep + man + (float)D0;
        /* floor(d) as a float (an exact integer d may come out one lower with f = 1, which reads the same
         * sample), then as an int */
        float fl = (d - 0.5f + MAGIC) - MAGIC;
        float f = d - fl;
        int32_t di = (int32_t)fl;
        int32_t i0 = (wp - di) & MASK;
        int32_t i1 = (i0 - 1) & MASK;
        int32_t ir = (wp - D0) & MASK;

        float t0 = l0[i0];
        float m = t0 + (l0[i1] - t0) * f;
        float hp = m - lp0;
        lp0 += HPC * hp;
        float w = xl[n] + fb * hp;
        w = w > 1.0f ? 1.0f : w;
        l0[wp] = w < -1.0f ? -1.0f : w;
        float ref = l0[ir];
        xl[n] = ref - h * ref + hm * m;

        t0 = l1[i0];
        m = t0 + (l1[i1] - t0) * f;
        hp = m - lp1;
        lp1 += HPC * hp;
        w = xr[n] + fb * hp;
        w = w > 1.0f ? 1.0f : w;
        l1[wp] = w < -1.0f ? -1.0f : w;
        ref = l1[ir];
        xr[n] = ref - h * ref + hm * m;

        wp = (wp + 1) & MASK;
    }
    s->dep = dep;
    s->man = man;
    s->fb = fb;
    s->h = h;
    s->hm = hm;
    s->lp[0] = lp0;
    s->lp[1] = lp1;
    s->phase = phase;
    s->wp = wp;
}
