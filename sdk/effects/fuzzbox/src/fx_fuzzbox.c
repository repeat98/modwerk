/* SPDX-License-Identifier: MIT
 * Fuzzbox for the Digitakt II sound chip. The design and the Octatrack engine are by jrs1717
 * (sdk/octatrack/modules/fuzzbox, MIT); this port follows that module's reference.py, which is its specification,
 * in 32-bit float instead of 24-bit fixed point, and is under the same licence.
 *
 * Per channel: half-scale input, a one-pole high-pass, a one-pole band-limit, SPUT's dead zone, (OCTV: a full-wave
 * rectifier less its 40 Hz mean), the gain into the curve c + W (c - c^3) on the clamped value, then SUST's second
 * stage at x20 and its scooped tone, or the other modes' biased stage less the curve of the bias and a high-cut;
 * VOL x64 limited, a 10 Hz DC blocker, MIX. Once a block: the level follower, SPUT's threshold, the six glide
 * targets, the snap of a glide within 64/2^23 of its target, and a MODE change (VOL fades out, the constants
 * swap at zero, VOL fades back). Per sample: the six glides.
 *
 * At 48 kHz every one-pole is recomputed from its frequency and the tone quadratics refitted (gen_consts.py);
 * the glide (1/64 a sample at 44.1 kHz) and the follower (1/32 up, 1/2048 down per 16-sample call) keep their
 * time constants for 32-sample calls at 48 kHz.
 */
#include "fx_fuzzbox.h"
#include "fx_fuzzbox_consts.h"

#define N FX_FUZZBOX_FRAMES
enum { G, KB, KT, M, VOL, MIX };

struct fz_mode { float hpk, w, bias, lk, c0, c1, b0, b1, p0, p1, p2; };
static const struct fz_mode MODES[4] = { FZ_MODE_ROWS };

/* LIMIT(v, a) is v limited to +-a (a >= 0), ABS the magnitude. selcc compiles __builtin_clipf and
 * __builtin_copysignf to the chip's CLIP and COPYSIGN, one instruction each; its fminf and fmaxf keep C's NaN
 * rules and take five. Every limit here is symmetric, so CLIP does them all. */
#ifdef __SELACHE__
#define LIMIT(v, a) __builtin_clipf((v), (a))
#define FABS(v) __builtin_copysignf((v), 1.0f)
#else
#define LIMIT(v, a) __builtin_fmaxf(-(a), __builtin_fminf((a), (v)))
#define FABS(v) __builtin_fabsf(v)
#endif

/* The curve on the clamped value: c + W (c - c^3). Every caller uses this one expression, so the curve of the
 * bias in fz_mode is the same float the loop computes for a silent input, and silence stays exact silence. */
static inline float fz_curve(float u, float w)
{
    float c = LIMIT(u, 1.0f);
    return c + w * (c - c * (c * c));
}

/* The requested mode's constants; OCTV's rectifier high-pass starts clean. */
#pragma section("seg_l2_swco")
static void fz_mode(struct fx_fuzzbox *s)
{
    const struct fz_mode *m = &MODES[s->want];
    s->mode = s->want;
    s->hpk = m->hpk; s->w = m->w; s->bias = m->bias; s->lk = m->lk;
    s->c0 = m->c0; s->c1 = m->c1; s->b0 = m->b0; s->b1 = m->b1;
    s->p0 = m->p0; s->p1 = m->p1; s->p2 = m->p2;
    s->sb = fz_curve(s->bias, s->w);
    s->ch[0].oct = s->ch[1].oct = 0.0f;
}

#pragma section("seg_l2_swco")
void fx_fuzzbox_init(struct fx_fuzzbox *s)
{
    char *p = (char *)s;
    for (unsigned int i = 0; i < sizeof *s; ++i) p[i] = 0;
    fx_fuzzbox_set(s, 0, 64);
    fx_fuzzbox_set(s, 1, 64);
    fx_fuzzbox_set(s, 2, 64);
    fx_fuzzbox_set(s, 3, 127);
    fx_fuzzbox_set(s, 6, 0);
    fx_fuzzbox_set(s, 8, 0);
}

#pragma section("seg_l2_swco")
void fx_fuzzbox_set(struct fx_fuzzbox *s, int index, int value)
{
    const float k = (float)(value & 127) * (1.0f / 128.0f);
    switch (index) {
    case 0: s->d = k; break;
    case 1: s->t = k; s->t2 = k * k; break;
    case 2: { float v2 = k * k; s->vol4 = v2 * v2 * FZ_VOL_TOP; break; }
    case 3: s->mix = (value & 127) == 127 ? 1.0f : k; break;
    case 6: s->want = (value & 127) >> 5; break;
    case 8: s->sput = k * k * FZ_TK; break;
    default: break;
    }
}

/* The block runs in passes over both channels at once (two independent chains, so the chip's pipeline has work
 * while one waits): the front end into two scratch arrays, OCTV's rectifier, the gain, curve and tone, and the
 * back end in place on the bus. Each pass runs the glides it uses, one step a sample as the engine does; the
 * glide that SUST alone uses (M) also steps in the other modes, so its run is the engine's whatever the mode.
 * The arrays are one scratch area for all instances (the dispatcher runs the tracks one after another), not
 * part of the state. */
static float fz_l[N], fz_r[N];

#define FLUSH(v) if (FABS(v) < 8.8817842e-16f) (v) = 0.0f
#define STEP(r, t) r += FZ_GLIDE * ((t) - r)

#pragma section("seg_l2_swco")
void fx_fuzzbox(float *bus, struct fx_fuzzbox *s)
{
    /* MODE: the first block takes it at once; later a change waits for VOL's run to reach zero. The engine's
     * glide rounds down, so its run reaches zero; a float glide only approaches it, so a run within the snap
     * distance counts as zero here (and is set to it). This keeps the swap within a block of the engine's. */
    if (!s->seeded) {
        fz_mode(s);
        s->fading = 0;
    } else if (s->want != s->mode) {
        if (FABS(s->run[VOL]) >= FZ_SNAP)
            s->fading = 1;
        else {
            fz_mode(s);
            s->run[VOL] = 0.0f;
            s->fading = 0;
        }
    } else
        s->fading = 0;

    s->tgt[G] = s->c0 + s->c1 * s->d;
    s->tgt[KB] = s->b0 + s->b1 * s->d;
    s->tgt[KT] = s->p0 + s->p1 * s->t + s->p2 * s->t2;
    s->tgt[M] = s->t;

    /* The follower moves toward the last block's peak, quickly up, slowly down. */
    float pk = s->peak < 1.0f ? s->peak : 1.0f, env = s->env;
    env += (pk - env) * (pk > env ? FZ_ATK : FZ_REL);
    s->env = env;
    float mk = 2.0f * env * s->lk;
    mk = mk < FZ_M_FLOOR ? FZ_M_FLOOR : mk > 1.0f ? 1.0f : mk;
    const float thr = s->sput * env;
    s->tgt[VOL] = s->fading ? 0.0f : s->vol4 * mk;
    s->tgt[MIX] = s->mix;

    float *r = s->run;
    if (!s->seeded) {
        for (int i = 0; i < 6; ++i) r[i] = s->tgt[i];
        s->seeded = 1;
    }
    for (int i = 0; i < 6; ++i)
        if (FABS(s->tgt[i] - r[i]) < FZ_SNAP) r[i] = s->tgt[i];

    struct fx_fuzzbox_ch *kl = &s->ch[0], *kr = &s->ch[1];
    float *xl = bus, *xr = bus + N;

    /* Front end: half scale, the input high-pass, the band-limit (its step limited as the engine's word is),
     * SPUT's dead zone; and the follower's peak. */
    {
        const float hpk = s->hpk, tkb = s->tgt[KB];
        float rkb = r[KB], hl = kl->hp, hr = kr->hp, bl = kl->bl, br = kr->bl, peak = 0.0f;
        for (int i = 0; i < N; ++i) {
            float a = xl[i], b = xr[i];
            float pa = FABS(a), pb = FABS(b);
            peak = pa > peak ? pa : peak;
            peak = pb > peak ? pb : peak;
            STEP(rkb, tkb);
            a *= 0.5f; b *= 0.5f;
            hl += hpk * (a - hl); hr += hpk * (b - hr);
            a -= hl; b -= hr;
            bl += rkb * LIMIT(a - bl, 1.0f); br += rkb * LIMIT(b - br, 1.0f);
            fz_l[i] = bl - LIMIT(bl, thr); fz_r[i] = br - LIMIT(br, thr);
        }
        r[KB] = rkb; kl->hp = hl; kr->hp = hr; kl->bl = bl; kr->bl = br; s->peak = peak;
    }

    const int mode = s->mode;
    /* OCTV: the full-wave rectifier, less its mean (a 40 Hz high-pass). */
    if (mode == 3) {
        float ol = kl->oct, orr = kr->oct;
        for (int i = 0; i < N; ++i) {
            float a = FABS(fz_l[i]), b = FABS(fz_r[i]);
            ol += FZ_KO * (a - ol); orr += FZ_KO * (b - orr);
            fz_l[i] = a - ol; fz_r[i] = b - orr;
        }
        kl->oct = ol; kr->oct = orr;
    }

    /* Gain (x512 at half scale) and the curve c + W (c - c^3) on the limited value, a stateless pass; then
     * the tone. SUST: a second stage at x20 (the first's half, x20), quarter scale; its tone blends its
     * low-pass into a 1.6 kHz high-pass by M. VINT, CLIP, OCTV: one stage with the bias, less the curve of the
     * bias (so silence stays silence), quarter scale; a high-cut tone. */
    {
        const float w = s->w, tg = s->tgt[G];
        float rg = r[G];
        if (mode == 0) {
            for (int i = 0; i < N; ++i) {
                STEP(rg, tg);
                const float g = 512.0f * rg;
                float a = LIMIT(fz_l[i] * g, 1.0f), b = LIMIT(fz_r[i] * g, 1.0f);
                a = LIMIT(10.0f * (a + w * (a - a * (a * a))), 1.0f);
                b = LIMIT(10.0f * (b + w * (b - b * (b * b))), 1.0f);
                fz_l[i] = 0.25f * (a + w * (a - a * (a * a)));
                fz_r[i] = 0.25f * (b + w * (b - b * (b * b)));
            }
        } else {
            const float bias = s->bias, sb = s->sb;
            for (int i = 0; i < N; ++i) {
                STEP(rg, tg);
                const float g = 512.0f * rg;
                float a = LIMIT(fz_l[i] * g + bias, 1.0f), b = LIMIT(fz_r[i] * g + bias, 1.0f);
                fz_l[i] = 0.25f * ((a + w * (a - a * (a * a))) - sb);
                fz_r[i] = 0.25f * ((b + w * (b - b * (b * b))) - sb);
            }
        }
        r[G] = rg;
    }
    {
        const float tkt = s->tgt[KT], tm = s->tgt[M];
        float rkt = r[KT], rm = r[M], tll = kl->tl, tlr = kr->tl;
        if (mode == 0) {
            float thl = kl->th, thr2 = kr->th;
            for (int i = 0; i < N; ++i) {
                STEP(rkt, tkt); STEP(rm, tm);
                const float a = fz_l[i], b = fz_r[i];
                tll += rkt * (a - tll); tlr += rkt * (b - tlr);
                thl += FZ_KH * (a - thl); thr2 += FZ_KH * (b - thr2);
                fz_l[i] = tll + rm * ((a - thl) - tll);
                fz_r[i] = tlr + rm * ((b - thr2) - tlr);
            }
            kl->th = thl; kr->th = thr2;
        } else {
            for (int i = 0; i < N; ++i) {
                STEP(rkt, tkt); STEP(rm, tm);
                tll += rkt * (fz_l[i] - tll); tlr += rkt * (fz_r[i] - tlr);
                fz_l[i] = tll; fz_r[i] = tlr;
            }
        }
        r[KT] = rkt; r[M] = rm; kl->tl = tll; kr->tl = tlr;
    }

    /* Back end: VOL x64 limited, the 10 Hz DC blocker (its step and its output limited, as the engine's words
     * are), MIX against the dry signal, in place. */
    {
        const float tv = s->tgt[VOL], tx = s->tgt[MIX];
        float rv = r[VOL], rx = r[MIX], dl = kl->dc, dr = kr->dc;
        for (int i = 0; i < N; ++i) {
            STEP(rv, tv); STEP(rx, tx);
            const float v64 = 64.0f * rv, n = 1.0f - rx;
            float a = LIMIT(fz_l[i] * v64, 1.0f), b = LIMIT(fz_r[i] * v64, 1.0f);
            dl += FZ_KD * LIMIT(a - dl, 1.0f); dr += FZ_KD * LIMIT(b - dr, 1.0f);
            xl[i] = LIMIT(a - dl, 1.0f) * rx + xl[i] * n;
            xr[i] = LIMIT(b - dr, 1.0f) * rx + xr[i] * n;
        }
        r[VOL] = rv; r[MIX] = rx; kl->dc = dl; kr->dc = dr;
    }

    /* A decayed state is set to zero, so silence in ends in exact silence out and nothing reaches the
     * denormals: below 2^-50 (-300 dB) a state can no longer be heard through any gain here. */
    for (int c = 0; c < 2; ++c) {
        struct fx_fuzzbox_ch *k = &s->ch[c];
        FLUSH(k->hp); FLUSH(k->bl); FLUSH(k->tl); FLUSH(k->th); FLUSH(k->dc); FLUSH(k->oct);
    }
    FLUSH(s->env);
}
