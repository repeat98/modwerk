/* SPDX-License-Identifier: MIT
 * Air Chorus for the Digitakt II sound chip: see fx_airwindows_chorus.h for the values and the memory.
 * A port of Chris Johnson's Airwindows Chorus (MIT), after the Octatrack module sdk/octatrack/modules/airwindows-chorus.
 * Copyright (c) 2018 Chris Johnson. Digitakt II port copyright (c) 2026 Jannik Aßfalg, under the same MIT terms;
 * the full notice is in the LICENSE file at the root of this effect's folder.
 *
 * Per sample, as ChorusProc.cpp: the "air" pre-emphasis (a difference that alternates between an even and an odd
 * accumulator, which leak into each other by 1/256 and decay by 1/1.0001 a sample) adds factor x wet to the input;
 * that, limited to +-full scale as the Octatrack's store limits it, goes into the channel's ring; the read position is offset = range + range x wet x sin(sweep) samples back;
 * the three taps at floor(offset), +1, +2 are blended as s0 (1 - f) + s1 + s2 f - (second difference) / 50, halved;
 * out = effect x wet + dry x (1 - wet). Both channels share the LFO and the offset.
 *
 * From the Octatrack's 44.1 kHz, kept by meaning: the LFO rate in Hz (0.001 rad a sample at 44.1 kHz is 7.0187 Hz),
 * the centre delay in milliseconds (4,079.824 samples at 44.1 kHz is 92.513 ms, 4,440.62 samples here), and the
 * controls' glides in seconds (the Octatrack engine's per-sample pole of 1/1024 at 44.1 kHz, 23.2 ms, is
 * 1 - (1 - 1/1024)^(44100/48000) a sample here). The LFO's increment is the nearest whole count of a 2^32 cycle, so its
 * rate is within 0.5 count of the nominal (1.3e-5 relative at SPD 64, 8e-7 at 127). Kept in samples, as the original
 * keeps them at every rate: the air stage and the /50 correction, which answer the three-point read's own loss of
 * highs, itself a matter of samples.
 *
 * The ring, as the original's: each sample is written one place lower than the one before, so the sample `age`
 * samples old is at (write position + age) mod LINE and a read's three taps are three consecutive words. Positions 0
 * and 1 are also written to LINE and LINE + 1, so the taps never wrap. LINE is not a power of two (see the .h): the
 * read position wraps with two compares a sample instead of a mask.
 *
 * The rings are not cleared at init (the dispatcher runs init inside the block in which the effect is chosen, and
 * 71 KB of stores there would be paid on top of that block): the first COLD blocks after
 * init each clear a slice of the part a read can reach later, read at offset 0 (ages 0-2, written or cleared) and
 * leave the wet part silent, out = dry x (1 - wet); then every position within reach is cleared or written and the
 * effect runs as above. So the wet sound starts 10.7 ms after init.
 *
 * The dispatcher's entries (fx_airwindows_chorus_start, _run) keep their own copy of the three values in use, so a
 * choice costs init and three sets, and a block three compares more than the effect.
 *
 * Plain C for selcc: no divide, no library call, no inline asm, no branch in a sample loop, and short loops over
 * pointers that it turns into hardware loops: the glides, the LFO and the read position for the block's 32 samples
 * into scratch arrays; then for each channel the air stage (samples in pairs: the flip alternates every sample and a
 * block has an even number of them, so the first of a pair has flip set, as the original's first sample), the
 * ring's writes, and the reads and the mix. */
#include "fx_airwindows_chorus.h"

#define N FX_AIRWINDOWS_CHORUS_FRAMES
#define LINE FX_AIRWINDOWS_CHORUS_LINE
#define FULL FX_AIRWINDOWS_CHORUS_FULL_SCALE

#define SPD_TOP 628025.5969f        /* phase counts a sample at SPD 127: 0.001 rad at 44.1 kHz, 7.0187 Hz */
#define RNG_TOP 4440.624762f        /* samples at RNG 127: 4,079.824 at 44.1 kHz, 92.513 ms */
#define GLIDE 0.0008972524046f      /* 1 - (1 - 1/1024)^(44100/48000): the Octatrack engine's 23.2 ms pole */
#define KEEP 0.9991027476f          /* 1 - GLIDE */
#define AIR_K 0.00390625f           /* 1/256 */
#define AIR_R 0.99990001f           /* 1/1.0001 */
#define CORR 0.02f                  /* 1/50 */
#define TWO_M31 4.656612873077393e-10f /* 2^-31: the phase word to [-1, 1) */
#define MAGIC 12582912.0f           /* 1.5 x 2^23: its bits plus a small integer n are the float MAGIC + n */
#define MAGIC_BITS 0x4b400000
/* sin(pi x) on [0, 1/2], an odd polynomial of degree 9 fitted for the least largest error (3.3e-9) */
#define S1 3.141592502593994f
#define S3 -5.1677069664001465f
#define S5 2.5500314235687256f
#define S7 -0.5980451703071594f
#define S9 0.0772201269865036f

/* Snaps (before each block): a glide this close to its target is set to it, so MIX reaches exact 0 and 1 and no
 * glide's distance reaches the subnormals. Air states this small are set to zero (after each block), so silence in
 * ends in exact silence out; 2^-24 is below the last bit of a 24-bit converter. */
#define SNAP_SPD 0.00390625f        /* 2^-8 phase counts a sample (1e-12 Hz) */
#define SNAP_RNG 0.0000152587890625f /* 2^-16 samples */
#define SNAP_WET 0.000000059604644775390625f /* 2^-24 */
#define SNAP_AIR 0.000000059604644775390625f /* 2^-24 */

/* The cold start: COLD blocks each clear COLD_SLICE positions a channel from 1 up, [1, 1 + COLD x COLD_SLICE). With
 * init's write position 0, the first warm block writes LINE - COLD x N = 8,416 down to 8,385 and reads back to 8,883
 * samples (2 x 4,440.62 + 2): positions 8,385 to 8,927 and 0 (written by it and the cold blocks) and 1 to 8,371
 * (cleared). The cold blocks read only ages 0-2, which their own writes and the first slice cover. */
#define COLD 16
#define COLD_SLICE 524
/* The farthest tap a read reaches: floor(2 x RNG_TOP) + 2. */
#define REACH 8883
/* No later write of a block clobbers a tap of that block before its read. */
_Static_assert(LINE >= REACH + N, "a ring shorter than REACH + N loses taps to the block's later writes");
/* The cold slices stop short of the cold blocks' own writes, which run down from LINE - 1. */
_Static_assert(1 + COLD * COLD_SLICE <= LINE - COLD * N, "the cold slices would clear the cold blocks' writes");
/* The first warm block, written from LINE - COLD x N down, reads at most to REACH - COLD x N: cleared already. */
_Static_assert(REACH - COLD * N < 1 + COLD * COLD_SLICE, "the cold slices leave part of the first warm reads uncleared");

#ifdef __SELACHE__
#define ABS(v) __builtin_copysignf((v), 1.0f)
#define CLIP(v, a) __builtin_clipf((v), (a))
#else
#define ABS(v) __builtin_fabsf(v)
#define CLIP(v, a) __builtin_fmaxf(-(a), __builtin_fminf((a), (v)))
#endif
#define COPYSIGN(v, s) __builtin_copysignf((v), (s))

union fx_airwindows_chorus_bits { int32_t i; float f; };

/* Scratch shared by every call (one instance; the dispatcher runs effects one after another), per sample of the
 * block: the LFO's phase and then the first tap's position; RNG's glide and then the fraction; MIX's glide; a
 * channel's ring input; and zeros, the wet part's factor in a cold block. */
static int32_t ac_tap[N];
static float ac_frac[N], ac_mix[N], ac_in[N], ac_zero[N];

#pragma section("seg_l2_swco")
void fx_airwindows_chorus_set(struct fx_airwindows_chorus *s, int index, int value)
{
    int v = value < 0 ? 0 : value > 127 ? 127 : value;
    float k = v == 127 ? 1.0f : (float)v * (1.0f / 128.0f);
    float k4 = (k * k) * (k * k);
    float t, d;
    /* A new target moves the glide's distance by the change, so the glide's value runs on from where it is. */
    switch (index) {
    case 0:                                     /* SPD */
        t = k4 * SPD_TOP;
        s->e_spd += s->spd_t - t;
        s->spd_t = t;
        break;
    case 1:                                     /* RNG */
        t = k4 * RNG_TOP;
        d = s->rng_t - t;
        s->e_rng1 += d;
        s->e_rng2 += d;
        s->rng_t = t;
        break;
    case 5:                                     /* MIX */
        d = s->wet_t - k;
        s->e_wet1 += d;
        s->e_wet2 += d;
        s->wet_t = k;
        break;
    default:
        break;
    }
}

#pragma section("seg_l2_swco")
void fx_airwindows_chorus_init(struct fx_airwindows_chorus *s)
{
    /* Every value before the rings zero, as the original's constructor clears its states; the rings are cleared
     * over the first COLD blocks (their mirror words here). */
    float *p = (float *)s;
    for (int i = 0; i < (int)(((char *)s->line - (char *)s) / 4); ++i)
        p[i] = 0.0f;
    s->line[0][LINE] = s->line[0][LINE + 1] = s->line[1][LINE] = s->line[1][LINE + 1] = 0.0f;
    s->phase = 0x40000000u;                     /* pi/2, as the Octatrack module starts */
    s->cold = COLD;
    fx_airwindows_chorus_set(s, 0, 64);
    fx_airwindows_chorus_set(s, 1, 64);
    fx_airwindows_chorus_set(s, 5, 0);
}

/* One channel, in place on x[0..N-1]: the air stage, the ring's writes, the reads and the mix. */
#pragma section("seg_l2_swco")
static void ac_channel(float *x, float *line, int32_t wp, float *air, const float *wet)
{
    /* The air stage, samples in pairs: even takes +delta on the first (flip set), odd on the second. */
    {
        float pv = air[0], ev = air[1], od = air[2];
        const float *xi = x, *m = ac_mix;
        float *v = ac_in;
        /* What goes into the ring is limited to +-FULL, as the Octatrack's store into its ring saturates. */
        for (int n = 0; n < N / 2; ++n) {
            float dry = *xi++;
            float delta = pv - dry;
            ev += delta;
            od -= delta;
            float fac = ev;
            od = (od - (od - ev) * AIR_K) * AIR_R;
            ev = (ev - (ev - od) * AIR_K) * AIR_R;
            *v++ = CLIP(dry + fac * *m++, FULL);
            pv = dry;
            dry = *xi++;
            delta = pv - dry;
            od += delta;
            ev -= delta;
            fac = od;
            od = (od - (od - ev) * AIR_K) * AIR_R;
            ev = (ev - (ev - od) * AIR_K) * AIR_R;
            *v++ = CLIP(dry + fac * *m++, FULL);
            pv = dry;
        }
        air[0] = pv;
        air[1] = ABS(ev) < SNAP_AIR ? 0.0f : ev;
        air[2] = ABS(od) < SNAP_AIR ? 0.0f : od;
    }
    /* The writes, one place lower each (wrapping below 0 when wp < N - 1); then positions 0 and 1 again at LINE and
     * LINE + 1. */
    {
        const float *v = ac_in;
        float *q = line + wp;
        const int head = wp >= N - 1 ? N : wp + 1;
        for (int n = 0; n < head; ++n)
            *q-- = *v++;
        q = line + (LINE - 1);
        for (int n = head; n < N; ++n)
            *q-- = *v++;
        line[LINE] = line[0];
        line[LINE + 1] = line[1];
    }
    /* The reads and the mix. */
    {
        const int32_t *tp = ac_tap;
        const float *fr = ac_frac, *m = ac_mix, *w = wet;
        float *xo = x;
        for (int n = 0; n < N; ++n) {
            const float *p = line + *tp++;
            const float s0 = p[0], s1 = p[1], s2 = p[2], f = *fr++;
            const float e = (s0 * (1.0f - f) + s1 + s2 * f - ((s0 - s1) - (s1 - s2)) * CORR) * 0.5f;
            const float dry = *xo;
            *xo++ = e * *w++ + dry * (1.0f - *m++);
        }
    }
}

#pragma section("seg_l2_swco")
void fx_airwindows_chorus(float *bus, struct fx_airwindows_chorus *s)
{
    if (!s->seeded) {
        s->e_spd = s->e_rng1 = s->e_rng2 = s->e_wet1 = s->e_wet2 = 0.0f;
        s->seeded = 1;
    }
    if (ABS(s->e_spd) < SNAP_SPD)
        s->e_spd = 0.0f;
    if (ABS(s->e_rng1) < SNAP_RNG && ABS(s->e_rng2) < SNAP_RNG)
        s->e_rng1 = s->e_rng2 = 0.0f;
    if (ABS(s->e_wet1) < SNAP_WET && ABS(s->e_wet2) < SNAP_WET)
        s->e_wet1 = s->e_wet2 = 0.0f;

    /* Cold: clear this block's slice of both rings (the taps are set to offset 0 and the wet part to silence below). */
    const int cold = s->cold > 0;
    if (cold) {
        const int32_t from = 1 + (COLD - s->cold) * COLD_SLICE;
        float *a = &s->line[0][from], *b = &s->line[1][from];
        for (int i = 0; i < COLD_SLICE; ++i) {
            a[i] = 0.0f;
            b[i] = 0.0f;
        }
        s->line[0][LINE + 1] = s->line[0][1];
        s->line[1][LINE + 1] = s->line[1][1];
        s->cold -= 1;
    }

    /* The glides, a sample at a time: RNG's into ac_frac, MIX's into ac_mix, the LFO's phase into ac_tap. */
    {
        const float spd_t = s->spd_t, rng_t = s->rng_t, wet_t = s->wet_t;
        float es = s->e_spd, er1 = s->e_rng1, er2 = s->e_rng2, ew1 = s->e_wet1, ew2 = s->e_wet2;
        uint32_t phase = s->phase;
        int32_t *ph = ac_tap;
        float *rr = ac_frac, *m = ac_mix;
        for (int n = 0; n < N; ++n) {
            es *= KEEP;
            er1 *= KEEP;
            er2 += (er1 - er2) * GLIDE;
            ew1 *= KEEP;
            ew2 += (ew1 - ew2) * GLIDE;
            *rr++ = rng_t + er2;
            *m++ = wet_t + ew2;
            *ph++ = (int32_t)phase;
            phase += (uint32_t)(int32_t)(spd_t + es + 0.5f);
        }
        s->e_spd = es;
        s->e_rng1 = er1;
        s->e_rng2 = er2;
        s->e_wet1 = ew1;
        s->e_wet2 = ew2;
        s->phase = phase;
    }
    /* The LFO and the read position, in place: the first tap's position into ac_tap, the fraction into ac_frac. */
    {
        int32_t wp = s->wp;
        int32_t *tp = ac_tap;
        float *fr = ac_frac;
        const float *m = ac_mix;
        for (int n = 0; n < N; ++n) {
            const float x = (float)*tp * TWO_M31;                     /* the phase in half cycles, [-1, 1) */
            const float y = 0.5f - ABS(ABS(x) - 0.5f);                /* folded to [0, 1/2], same sine */
            const float y2 = y * y;
            const float sn = CLIP(COPYSIGN(y * (S1 + y2 * (S3 + y2 * (S5 + y2 * (S7 + y2 * S9)))), x), 1.0f);
            const float r2 = *fr;
            const float off = r2 + (r2 * *m++) * sn;
            const int32_t ai = (int32_t)off;                          /* floor: off >= 0 */
            union fx_airwindows_chorus_bits fb;
            fb.i = MAGIC_BITS + ai;
            int32_t t = wp + ai;                                      /* wp - n + ai: -(N - 1) .. LINE - 1 + REACH */
            t += t < 0 ? LINE : 0;
            t -= t >= LINE ? LINE : 0;
            *tp++ = t;
            *fr++ = off - (fb.f - MAGIC);
            wp -= 1;
        }
    }
    /* Cold: read at offset 0 (ages 0-2), the wet part silent. */
    const float *wet = ac_mix;
    if (cold) {
        for (int n = 0; n < N; ++n) {
            const int32_t t = s->wp - n;
            ac_tap[n] = t < 0 ? t + LINE : t;
            ac_frac[n] = 0.0f;
        }
        wet = ac_zero;
    }

    ac_channel(bus, s->line[0], s->wp, s->air[0], wet);
    ac_channel(bus + N, s->line[1], s->wp, s->air[1], wet);
    s->wp -= N;
    s->wp += s->wp < 0 ? LINE : 0;
}

/* The dispatcher's entries ("api": "params"). params[slot] is the knob's value << 8 (fraction bits under an LFO);
 * only slots 0, 1 and 5 mean anything here. */
static const int ac_slots[3] = { 0, 1, 5 };

static inline int ac_value(int32_t word)
{
    const int32_t v = word >> 8;
    return v < 0 ? 0 : v > 127 ? 127 : (int)v;
}

#pragma section("seg_l2_swco")
void fx_airwindows_chorus_start(struct fx_airwindows_chorus *s, const int32_t *params)
{
    fx_airwindows_chorus_init(s);
    for (int k = 0; k < 3; ++k) {
        s->seen[k] = ac_value(params[ac_slots[k]]);
        fx_airwindows_chorus_set(s, ac_slots[k], s->seen[k]);
    }
}

#pragma section("seg_l2_swco")
void fx_airwindows_chorus_run(float *bus, struct fx_airwindows_chorus *s, const int32_t *params)
{
    for (int k = 0; k < 3; ++k) {
        const int v = ac_value(params[ac_slots[k]]);
        if (v != s->seen[k]) {
            s->seen[k] = v;
            fx_airwindows_chorus_set(s, ac_slots[k], v);
        }
    }
    fx_airwindows_chorus(bus, s);
}
