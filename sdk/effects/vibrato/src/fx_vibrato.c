/* SPDX-License-Identifier: MIT
 * VIBRATO for the Digitakt II sound chip: see fx_vibrato.h for the slots and the memory.
 * VIBRATO's design, its DSP56300 code, its SPD and DEP glide and its float reference (vibrato_ref.py) are by
 * Bryan T (bryantysinger), contributed to octabam (pull request 1045 and commit 0869753f) under octabam's MIT
 * License, Copyright (c) 2026 Sam Banks. This port follows that reference at 48 kHz (tests/vibrato_dt2.py is its
 * float model) under the same terms. C port Copyright (c) 2026 repeat98, MIT (LICENSE).
 *
 * One modulated delay a channel, wet only, MIX blends the dry input back. Every shape is a pitch trajectory and
 * the delay its integral: SINE (delay sin), TRI (delay +-4u(1-u)), SQR (delay a triangle: a two-note trill),
 * RND (a new pitch each half cycle, integrated), scaled by the swing H = dev * per * FAC[shape], capped at LIM.
 * Every 16 samples (two knots a call): SPD's and DEP's glides, the tables, the duck, the LFO phase, each
 * channel's knot and SLEW, the walk's slope and MIX's run. Every sample: the tap walks a 16th of the way to its
 * knot (limited to max(1.5 dev, 0.006) a sample), the line is read toward the older neighbour, the input
 * written, and out = m wet + (1 - m) dry.
 *
 * No divide, no library call and no inline asm: the sine is a polynomial, SLEW's divide a Newton reciprocal
 * (once a knot, and only when SLEW is slower than the knot step). Constants: fx_vibrato_tables.h. */
#include "fx_vibrato.h"
#include "fx_vibrato_tables.h"

#define N FX_VIBRATO_FRAMES
#define B FX_VIBRATO_BLOCK
#define LINE FX_VIBRATO_LINE
#define DMIN 2.0f
#define DUCK_FULL 0x800000
#define KMASK 2047                               /* a tap's floor is under 2^11: see the sample loop */
_Static_assert(LINE <= KMASK, "the tap's floor must fit KMASK");
#define WORD_MAX ((127 << 8) | 255)
#define SLEW_SNAP 9.5367431640625e-07f           /* 2^-20 of a sample */
#define TWO_M24 5.9604644775390625e-08f
#define TWO_M32 2.3283064365386963e-10f
#define ABS(x) ((x) < 0.0f ? -(x) : (x))

union vb_bits { uint32_t u; float f; };

/* sin(2 pi phase), phase a cycle in 2^32: the phase to z in [-1/2, 1/2) exactly (24 bits), folded into
 * [-1/4, 1/4], then the odd polynomial. */
#pragma section("seg_l2_swco")
static float vb_sin(uint32_t ph)
{
    float z = (float)(int32_t)((ph + 0x80000000u) >> 8) * TWO_M24 - 0.5f;
    if (z > 0.25f)
        z = 0.5f - z;
    else if (z < -0.25f)
        z = -0.5f - z;
    float z2 = z * z;
    return z * (VB_S1 + z2 * (VB_S3 + z2 * (VB_S5 + z2 * (VB_S7 + z2 * (VB_S9 + z2 * VB_S11)))));
}

/* A periodic shape's normalised delay offset at the phase. */
#pragma section("seg_l2_swco")
static float vb_shape(int32_t shape, uint32_t ph)
{
    if (shape == 0)
        return vb_sin(ph);
    if (shape == 1) {
        float u = (float)(int32_t)((ph << 1) >> 8) * TWO_M24;
        float g = 4.0f * u * (1.0f - u);
        return (ph & 0x80000000u) ? -g : g;
    }
    float v = (float)(int32_t)((ph + 0x40000000u) >> 8) * TWO_M24 - 0.5f;
    return 1.0f - 4.0f * ABS(v);
}

/* 1/x for a positive normal x: a bit-pattern guess and three Newton steps (within 1e-7). */
#pragma section("seg_l2_swco")
static float vb_recip(float x)
{
    union vb_bits b;
    b.f = x;
    b.u = 0x7ef311c3u - b.u;
    float y = b.f;
    y = y * (2.0f - x * y);
    y = y * (2.0f - x * y);
    y = y * (2.0f - x * y);
    return y;
}

/* A knob table at k (knob units, 0 .. 127.996): entry k/4 and the rest. */
#pragma section("seg_l2_swco")
static float vb_tab(const float *t, float k)
{
    float q = k * 0.25f;
    int32_t i = (int32_t)q;
    if (i > 31)
        i = 31;
    return t[i] + (q - (float)i) * (t[i + 1] - t[i]);
}

/* SPD's or DEP's glide: two one-poles in a row, each snapped onto its target within 1/256; on at once when
 * unprimed. */
#pragma section("seg_l2_swco")
static float vb_glide(float *st, float t, int32_t primed)
{
    for (int i = 0; i < 2; ++i) {
        float v = primed ? st[i] : t;
        float e = t - v;
        v = ABS(e) < 0.00390625f ? t : v + e * VB_GLIDE;
        st[i] = t = v;
    }
    return t;
}

/* RND's draw: 16 steps of the 24-bit Galois LFSR, the state as a signed fraction. */
#pragma section("seg_l2_swco")
static float vb_draw(struct fx_vibrato *s)
{
    uint32_t r = s->noise;
    for (int i = 0; i < 16; ++i)
        r = (r >> 1) ^ ((0u - (r & 1u)) & 0xe10000u);
    s->noise = r;
    return (float)(int32_t)(r << 8) * 4.656612873077393e-10f;   /* 2^-31 */
}

/* Once a knot (16 samples): the glides, the duck, the phase, the knots and their walks, MIX's run. */
#pragma section("seg_l2_swco")
static void vb_block(struct fx_vibrato *s)
{
    const int32_t *k = s->word;
    const float spd = vb_glide(s->gs, (float)k[0] * 0.00390625f, s->primed);
    const float dep = vb_glide(s->gd, (float)k[1] * 0.00390625f, s->primed);
    const uint32_t dphi_u = (uint32_t)(int32_t)vb_tab(VB_INC, spd) * (uint32_t)B;
    const float dphi = (float)(int32_t)dphi_u * TWO_M32;
    const float per = vb_tab(VB_PER, spd);
    const float dev = vb_tab(VB_DEV, dep);

    /* The duck: a SHP change brings the wet down; the shape switches once MIX's run is on 0, and the knots
     * snap to the new shape on that block. */
    const int32_t want = k[6] >> 13;
    if (want != s->running) {
        if (s->ei >= DUCK_FULL && s->mi == 0.0f) {
            s->running = want;
            s->primed = 0;
        } else {
            s->ei += VB_DUCK;
            if (s->ei > DUCK_FULL)
                s->ei = DUCK_FULL;
        }
    } else {
        s->ei -= VB_DUCK;
        if (s->ei < 0)
            s->ei = 0;
    }
    const int32_t shape = s->running;
    const float fac = shape == 0 ? VB_FAC0 : shape == 1 ? 0.125f : 0.25f;
    float H = dev * per * fac;
    H = H > VB_LIM ? VB_LIM : H;
    float smax = 1.5f * dev;
    smax = smax < VB_SLOPE_FLOOR ? VB_SLOPE_FLOOR : smax;

    const uint32_t p0 = s->phase, p1 = p0 + dphi_u;
    s->phase = p1;
    float raw0, raw1;
    if (shape == 3) {
        if ((p0 ^ p1) & 0x80000000u) {                     /* a half cycle began: a new random pitch */
            const float n1 = vb_draw(s), n2 = vb_draw(s);
            const float wd = (float)k[3] * 3.0517578125e-05f;  /* WID / 128 */
            s->u[0] = s->x[0] * 0.5f + n1 * 0.5f;
            s->u[1] = s->x[1] * 0.5f + (n1 + wd * (n2 - n1)) * 0.5f;
        }
        float x0 = s->x[0] - 4.0f * s->u[0] * dphi, x1 = s->x[1] - 4.0f * s->u[1] * dphi;
        x0 = x0 > 1.0f ? 1.0f : x0 < -1.0f ? -1.0f : x0;
        x1 = x1 > 1.0f ? 1.0f : x1 < -1.0f ? -1.0f : x1;
        s->x[0] = x0;
        s->x[1] = x1;
        raw0 = H * x0;
        raw1 = H * x1;
    } else {
        raw0 = H * vb_shape(shape, p1);
        raw1 = H * vb_shape(shape, p1 + ((uint32_t)k[3] << 16));
    }

    /* SLEW: a one-pole on the offset, c = dphi / q with q = SLEW/512 of a cycle, 1 when q is under a knot's
     * step. */
    const float ks = (float)k[2] * 0.00390625f;
    float c = 1.0f;
    if (ks * 0.001953125f > dphi) {
        c = dphi * 512.0f * vb_recip(ks);
        c = c > 1.0f ? 1.0f : c;
    }
    const int32_t primed = s->primed;
    for (int ch = 0; ch < 2; ++ch) {
        const float raw = ch ? raw1 : raw0;
        const float e = raw - s->off[ch];
        const float off = (!primed || ABS(e) < SLEW_SNAP) ? raw : s->off[ch] + c * e;
        s->off[ch] = off;
        float knot = DMIN + H + off;
        knot = knot > VB_DMAX ? VB_DMAX : knot < DMIN ? DMIN : knot;
        float d = primed ? s->d[ch] : knot;
        d = d > VB_DMAX ? VB_DMAX : d < DMIN ? DMIN : d;   /* never needed; keeps the read in the line */
        s->d[ch] = d;
        float sl = (knot - d) * (1.0f / (float)B);
        s->slope[ch] = sl > smax ? smax : sl < -smax ? -smax : sl;
    }

    /* MIX: the run moves 1 - (7/8)^(44100/FS) of the way a knot, in a straight line, and snaps within
     * 128/2^23; the duck scales its target. */
    const float mw = k[5] >= (127 << 8) ? 1.0f : (float)k[5] * 3.0517578125e-05f;
    const float meff = mw * ((float)(DUCK_FULL - s->ei) * 1.1920928955078125e-07f);
    const float e = meff - s->mi;
    if (ABS(e) < VB_MIX_SNAP) {
        s->mi = meff;
        s->mstep = 0.0f;
    } else
        s->mstep = e * VB_MIXF;
    s->primed = 1;
}

#pragma section("seg_l2_swco")
void fx_vibrato_set_word(struct fx_vibrato *s, int index, int32_t word)
{
    if (index < 0 || index >= FX_VIBRATO_WORDS)
        return;
    s->word[index] = word < 0 ? 0 : word > WORD_MAX ? WORD_MAX : word;
}

#pragma section("seg_l2_swco")
void fx_vibrato_set(struct fx_vibrato *s, int index, int value)
{
    fx_vibrato_set_word(s, index, (value < 0 ? 0 : value > 127 ? 127 : value) << 8);
}

#pragma section("seg_l2_swco")
void fx_vibrato_init(struct fx_vibrato *s)
{
    /* Everything zero (the lines too), the duck fully down so the wet fades in, the knobs at the defaults;
     * the first block snaps the glides, the knots and the taps onto the knobs. */
    uint32_t *p = (uint32_t *)s;
    for (unsigned int i = 0; i < sizeof *s / sizeof *p; ++i)
        p[i] = 0;
    s->noise = 0x5eed01u;
    s->ei = DUCK_FULL;
    fx_vibrato_set(s, 0, 80);
    fx_vibrato_set(s, 1, 48);
    fx_vibrato_set(s, 5, 127);
}

#pragma section("seg_l2_swco")
void fx_vibrato(float *bus, struct fx_vibrato *s)
{
    float *line0 = s->line[0], *line1 = s->line[1];
    int32_t w = s->w;
    for (int h = 0; h < N; h += B) {
        vb_block(s);
        float *xl = bus + h, *xr = bus + N + h;
        float d0 = s->d[0], d1 = s->d[1], m = s->mi;
        const float sl0 = s->slope[0], sl1 = s->slope[1], ms = s->mstep;
        for (int n = 0; n < B; ++n) {
            w = w == LINE - 1 ? 0 : w + 1;
            m += ms;
            const float g = 1.0f - m;
            d0 += sl0;
            d1 += sl1;
            /* floor(d): d stays in DMIN .. VB_DMAX (positive), so the cast's truncation (SHARC TRUNC: toward
             * zero whatever MODE1's TRUNC and RND32 bits say) is the floor and d - k is exact. k is under
             * KMASK, so the mask changes nothing; it lets selcc convert k with one FLOAT. Then the two
             * neighbours, the older at +1 */
            int32_t k = (int32_t)d0;
            float f = d0 - (float)(k & KMASK);
            int32_t i0 = w - k;
            i0 = i0 < 0 ? i0 + LINE : i0;
            int32_t i1 = i0 == 0 ? LINE - 1 : i0 - 1;
            float t0 = line0[i0];
            float tap = t0 + f * (line0[i1] - t0);
            float x = xl[n];
            line0[w] = x;
            xl[n] = m * tap + g * x;

            k = (int32_t)d1;
            f = d1 - (float)(k & KMASK);
            i0 = w - k;
            i0 = i0 < 0 ? i0 + LINE : i0;
            i1 = i0 == 0 ? LINE - 1 : i0 - 1;
            t0 = line1[i0];
            tap = t0 + f * (line1[i1] - t0);
            x = xr[n];
            line1[w] = x;
            xr[n] = m * tap + g * x;
        }
        s->d[0] = d0;
        s->d[1] = d1;
        s->mi = m;
    }
    s->w = w;
}

#pragma section("seg_l2_swco")
void fx_vibrato_start(struct fx_vibrato *s, const int32_t *params)
{
    /* RND's seed is init's, whatever the state's address: the output may depend on nothing but the calls, so
     * the host and the sound chip give the same bits (sdk/tests/test_effects.py). Tracks that start RND on the
     * same block with the same SPD draw the same sequence, as the periodic shapes start on the same phase. */
    fx_vibrato_init(s);
    for (int i = 0; i < FX_VIBRATO_WORDS; ++i)
        fx_vibrato_set_word(s, i, params[i]);
}

#pragma section("seg_l2_swco")
void fx_vibrato_run(float *bus, struct fx_vibrato *s, const int32_t *params)
{
    for (int i = 0; i < FX_VIBRATO_WORDS; ++i)
        fx_vibrato_set_word(s, i, params[i]);
    fx_vibrato(bus, s);
}
