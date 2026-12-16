/* SPDX-License-Identifier: MIT
 * Resonator for the Digitakt II sound chip. Copyright (c) 2026 Jannik Aßfalg, MIT (the Octatrack module's
 * LICENSE). A port of sdk/octatrack/modules/resonator: its resonator.asm and tables.py are the specification;
 * this is the same effect in 32-bit float at 48 kHz (tests/model48.py is its definition). The partial ratios are
 * textbook acoustics; the Colundi sequence is Aleksi Perälä's (colundi.net), carried as the Octatrack module
 * carries it.
 *
 * Eight coupled-form (rotation) resonators, u' = C u - S v + G e, v' = S u + C v, with C = r cos w, S = r sin w:
 * a partial's pitch is exactly the rotation's angle, so a new pitch or decay takes effect without a transient.
 * Mode m belongs to voice m mod VOIC as its partial m div VOIC; a voice's note is the root plus its chord offset,
 * snapped into SCALE's key, or with COLN the Colundi frequency nearest the root's times the chord's ratio; TYPE
 * multiplies it by the partial's ratio and weights it by the partial's level. Each partial above a voice's first
 * rings 4 DCAY steps shorter. A partial TYPE leaves out, or one at or above 19,845 Hz, takes no input and rings
 * down at its last pitch.
 *
 * A block: the knobs; a retune of all eight modes when a value they depend on changed (the Octatrack retunes one
 * mode a 16-sample block, so a change settles in 2.9 ms; here it settles at the next block, 0.67 ms); the
 * exciter (L+R)/8 limited to +-4, through TONE's one-pole; each live mode over the block into the left and right
 * sums (modes 0 and 1 both, 2/4/6 left, 3/5/7 right); then per channel the ring x GAIN/2 limited to +-1, the soft
 * clip x - x^3/3, and the mix at constant power. The ring is kept at 1/16 as the Octatrack keeps it, so the soft
 * clip sits where it sits there.
 *
 * No SIMD (sdk/effects/README.md): the left and right sums share one array, interleaved, so every loop over them
 * steps two words a pass. selcc pairs two passes of a loop onto PEx and PEy only where its pointers step one word
 * a pass; with separate left and right arrays it paired the output loop (a MODE1 PEYEN region). Interleaved, no
 * loop pairs, and the output loop costs less than the paired one did (tests/bench.py; NOTES.md).
 *
 * A NaN input sample (or L + R that makes one, +inf with -inf) excites nothing: it is taken as 0 before the limit,
 * so the ring state never holds a NaN and the effect is clean again on the next finite sample; the dry part passes
 * the NaN through on its own sample. An infinite sample is limited to +-4 like any over-range one.
 *
 * Exact silence: a mode whose state is below 2^-33 at the start of a block is set to zero (and skipped while it
 * takes no input), as is TONE's one-pole; silence in therefore ends in exact zeros out, and nothing decays into
 * the denormals (the SHARC has none; a host build would). */
#include "fx_resonator.h"
#include "fx_resonator_tables.h"

#define N FX_RESONATOR_FRAMES

/* LIMIT(v, a) is v limited to +-a (a >= 0), FABS the magnitude: selcc makes __builtin_clipf and
 * __builtin_copysignf one instruction each (CLIP, COPYSIGN). */
#ifdef __SELACHE__
#define LIMIT(v, a) __builtin_clipf((v), (a))
#define FABS(v) __builtin_copysignf((v), 1.0f)
#else
#define LIMIT(v, a) __builtin_fmaxf(-(a), __builtin_fminf((a), (v)))
#define FABS(v) __builtin_fabsf(v)
#endif

/* sin(pi t) for 0 <= t <= 1/2 (gen_tables.py's polynomial, relative error under 1e-8). */
#pragma section("seg_l2_swco")
static float rz_sinpi(float t)
{
    const float t2 = t * t;
    return t * (RZ_S0 + t2 * (RZ_S1 + t2 * (RZ_S2 + t2 * (RZ_S3 + t2 * (RZ_S4 + t2 * RZ_S5)))));
}

/* A note (>= 0) into SCALE's key, the nearest scale note (ties down), then limited to 0..127. */
#pragma section("seg_l2_swco")
static int rz_snap(int n, int scale)
{
    if (scale)
        n += RZ_SNAP[RZ_SCROW[scale] + RZ_PC[n - RZ_SCKEY[scale] + 12]];
    return n < 0 ? 0 : n > 127 ? 127 : n;
}

/* The Colundi theta nearest to target by ratio: the last entry at or below it (or the first), then the next one
 * up if target^2 > lower x upper. */
#pragma section("seg_l2_swco")
static float rz_colundi(float target)
{
    int i = 0;
    for (int step = 64; step; step >>= 1)
        if (RZ_COL[i + step] <= target)
            i += step;
    if (i < 127 && target * target > RZ_COL[i] * RZ_COL[i + 1])
        ++i;
    return RZ_COL[i];
}

/* Every mode's C, S and G from the knobs. */
#pragma section("seg_l2_swco")
static void rz_tune(struct fx_resonator *s, int ptch, int chrd, int dcay, int col, int type, int voic, int scale)
{
    float vt[4];
    const int nv = voic + 1;
    if (col) {
        const float base = RZ_COL[ptch];
        for (int v = 0; v < nv; ++v)
            vt[v] = rz_colundi(base * RZ_CRATIO[chrd][v]);
    } else {
        const int root = rz_snap(ptch, scale);
        for (int v = 0; v < nv; ++v)
            vt[v] = RZ_NOTE[rz_snap(root + RZ_SEMI[chrd][v], scale)];
    }
    for (int m = 0; m < FX_RESONATOR_MODES; ++m) {
        struct fx_resonator_mode *md = &s->m[m];
        const int vj = RZ_VJ[voic][m], p = vj & 7;
        const float ratio = RZ_TRATIO[type][p];
        const float t = vt[vj >> 3] * ratio;
        if (ratio == 0.0f || t >= RZ_MUTE) {
            md->g = 0.0f;               /* keeps C and S: it rings down at its last pitch */
            continue;
        }
        int d = dcay - 4 * p;
        if (d < 0)
            d = 0;
        float sn, cs;
        if (t <= 0.5f) {
            sn = rz_sinpi(t);
            cs = rz_sinpi(0.5f - t);
        } else {
            sn = rz_sinpi(1.0f - t);
            cs = -rz_sinpi(t - 0.5f);
        }
        md->c = RZ_R[d] * cs;
        md->s = RZ_R[d] * sn;
        md->g = RZ_G[d] * RZ_TAMP[type][p];
    }
}

#pragma section("seg_l2_swco")
void fx_resonator_init(struct fx_resonator *s, const int32_t *params)
{
    (void)params;                       /* the first block tunes from them */
    for (int m = 0; m < FX_RESONATOR_MODES; ++m) {
        struct fx_resonator_mode *md = &s->m[m];
        md->c = 0.0f;
        md->s = 0.0f;
        md->u = 0.0f;
        md->v = 0.0f;
        md->g = 0.0f;
    }
    s->lp = 0.0f;
    s->key = -1;
}

#pragma section("seg_l2_swco")
void fx_resonator(float *bus, struct fx_resonator *s, const int32_t *params)
{
    /* The knobs: whole values 0..127 (an LFO's fraction dropped, as the Octatrack drops it), but GAIN keeps its
     * fraction (the Octatrack scales GAIN's whole word). STEPPED values to their zones. */
    int k[10];
    for (int i = 0; i < 10; ++i) {
        const int32_t w = params[i] >> 8;
        k[i] = w < 0 ? 0 : w > 127 ? 127 : (int)w;
    }
    const int chrd = (k[1] * 14) >> 7, col = k[6] >> 6, type = (k[7] * 7) >> 7, voic = k[8] >> 5;
    const int scale = (k[9] * 121) >> 7;
    const int32_t key = k[0] | chrd << 7 | k[2] << 11 | col << 18 | type << 19 | voic << 22 | scale << 24;
    if (key != s->key) {
        rz_tune(s, k[0], chrd, k[2], col, type, voic, scale);
        s->key = key;
    }
    const int tone = k[3], mix = k[5];
    const float tk = RZ_TONEK[tone];
    const float wl = tone < 64 ? 1.0f : tone == 64 ? 0.0f : -1.0f;  /* low-pass, flat, high-pass (x - lp) */
    const float wd = tone < 64 ? 0.0f : 1.0f;

    float e[N], lr[2 * N];             /* the ring sums, left and right interleaved */
    float *xl = bus, *xr = bus + N;

    /* The exciter, and its peak (a block without input leaves a silent mode alone). */
    float lp = s->lp, pk = 0.0f;
    if (FABS(lp) < RZ_FLUSH)
        lp = 0.0f;
    for (int i = 0; i < N; ++i) {
        float x = (xl[i] + xr[i]) * 0.125f;
        x = LIMIT(x == x ? x : 0.0f, 4.0f);      /* a NaN sample excites nothing (CLIP would pass it on) */
        lp += tk * (x - lp);
        const float y = wl * lp + wd * x;
        const float a = FABS(y);
        e[i] = y;
        pk = a > pk ? a : pk;
        lr[2 * i] = 0.0f;
        lr[2 * i + 1] = 0.0f;
    }
    s->lp = lp;
    if (pk < RZ_FLUSH)                  /* below -190 dBFS: no input (and no denormal products on a host) */
        pk = 0.0f;

    /* The modes, one at a time over the block. */
    for (int m = 0; m < FX_RESONATOR_MODES; ++m) {
        struct fx_resonator_mode *md = &s->m[m];
        float u = md->u, v = md->v;
        if (FABS(u) < RZ_FLUSH && FABS(v) < RZ_FLUSH) {
            md->u = 0.0f;
            md->v = 0.0f;
            if (md->g == 0.0f || pk == 0.0f)
                continue;
            u = 0.0f;
            v = 0.0f;
        }
        const float c = md->c, sn = md->s, g = md->g;
        if (m < 2) {
            for (int i = 0; i < N; ++i) {
                const float nu = c * u - sn * v + g * e[i];
                v = sn * u + c * v;
                u = nu;
                lr[2 * i] += u;
                lr[2 * i + 1] += u;
            }
        } else {
            float *d = lr + (m & 1);
            for (int i = 0; i < N; ++i) {
                const float nu = c * u - sn * v + g * e[i];
                v = sn * u + c * v;
                u = nu;
                d[2 * i] += u;
            }
        }
        md->u = u;
        md->v = v;
    }

    /* The ring x GAIN/2, limited, soft-clipped (x - x^3/3, at most 2/3), and the mix. */
    int32_t gr = params[4];
    gr = gr < 0 ? 0 : gr > 32767 ? 32767 : gr;
    const float gw = (float)gr * (1.0f / 512.0f);          /* GAIN/2: GAIN/32 x the ring's 1/16 */
    const float dg = RZ_MIXD[mix], wg = RZ_MIXW[mix];
    for (int i = 0; i < N; ++i) {
        const float a = LIMIT(gw * lr[2 * i], 1.0f), b = LIMIT(gw * lr[2 * i + 1], 1.0f);
        const float ca = a - a * a * a * 0.333333333f, cb = b - b * b * b * 0.333333333f;
        xl[i] = xl[i] * dg + wg * ca;
        xr[i] = xr[i] * dg + wg * cb;
    }
}
