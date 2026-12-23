// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include "nb_engine.h"
#define INC_MAX 0x2e000000u
static const int16_t gain[NB_COROS] = {11000, 8500, 7000, 6000};
static int32_t clamp(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline __attribute__((always_inline)) uint32_t next(Nb *k)
{
    uint32_t x = k->rng;
    x ^= x << 13, x ^= x >> 17, x ^= x << 5;
    return k->rng = x;
}
void nb_reset(Nb *k)
{
    uint32_t *p = (uint32_t *)k;
    for (unsigned i = 0; i < sizeof *k / 4u; ++i) p[i] = 0;
    k->rng = 0x6a09e667u;
    for (unsigned v = 0; v < NB_VOICES; ++v) {
        k->ph[v] = next(k);
        k->wd[v] = k->wt[v] = (int32_t)next(k) >> 16;
    }
    for (unsigned c = 0; c < NB_COROS; ++c) k->bd[c] = k->bt[c] = (int32_t)(next(k) >> 17);
}
static uint32_t cmul(uint32_t base, int32_t off)
{
    const int32_t octq = 1200 * 256;
    const int32_t oct = off >= 0 ? off / octq : -((octq - 1 - off) / octq);
    const int32_t rem = off - oct * octq;
    const unsigned idx = (unsigned)rem >> 8, fr = (unsigned)rem & 255u;
    const int32_t a = nb_cents[idx], b = nb_cents[idx + 1u];
    const uint32_t t = 32768u + (uint32_t)(a + (((b - a) * (int32_t)fr) >> 8));
    uint32_t v = (((base >> 16) * t) << 1) + (((base & 0xffffu) * t) >> 15);
    if (oct > 0) v = v > (INC_MAX >> oct) ? INC_MAX : v << oct;
    else if (oct < 0) v = oct <= -16 ? 0u : v >> -oct;
    return v < 4096u ? 4096u : v > INC_MAX ? INC_MAX : v;
}
static const uint8_t drate[4] = {0, 6, 24, 60}, dchance[4] = {0, 12, 48, 120}, ddepth[4] = {0, 8, 16, 35};
static const int16_t detf[NB_COROS] = {256, 200, 230, 180};
static void nb_frame(Nb *k, const NbControls *c, int first)
{
    const unsigned nc = (c->coro & 3u) < 2u ? 1u + (c->coro & 3u) : 3u, nv = 2u * nc, dr = c->drft & 3u;
    for (unsigned v = 0; v < nv; ++v) {
        k->wd[v] += ((k->wt[v] - k->wd[v]) * drate[dr]) >> 14;
        if ((next(k) >> 16) < dchance[dr]) k->wt[v] = (int32_t)next(k) >> 16;
    }
    const int32_t mv = (int32_t)(c->move & 127u) * 258;
    const int32_t det = nb_detn[c->detn & 127u], mvh = mv >> 1, mvx = mv >> 5;
    int32_t sidec[NB_COROS];
    if (!mv) for (unsigned i = 0; i < nc; ++i) k->fr.gt[i] = 32767, sidec[i] = (det * detf[i]) >> 8;
    else for (unsigned i = 0; i < nc; ++i) {
        k->bd[i] += ((k->bt[i] - k->bd[i]) * 6) >> 14;
        if ((next(k) >> 20) == 0u) {
            const int32_t r = (int32_t)(next(k) >> 17);
            k->bt[i] = k->bt[i] > 16384 ? r >> 2 : 22937 + ((r * 9) >> 5);
        }
        k->fr.gt[i] = 32767 - (((32767 - k->bd[i]) * ((mv * 10) >> 5)) >> 15);
        const int32_t bb = k->bd[i] - 16384;
        const int32_t base = (det * detf[i]) >> 8;
        sidec[i] = base + ((base * ((bb * mvh) >> 14)) >> 14) + (((bb >> 4) * mvx) >> 8);
    }
    unsigned raw = c->ptch >> 8, frac = c->ptch & 255u;
    if (raw < 4u) raw = 4u, frac = 0;
    if (raw >= 124u) raw = 124u, frac = 0;
    /* PTCH in Flex's units (64 the octave's C, 5 a semitone) over the octave OCT picks: 60 table steps an octave */
    const unsigned at = 60u * (c->oct > NB_OCT_TOP ? NB_OCT_TOP : c->oct) + raw - 4u;
    const uint32_t ra = nb_root[at], rb = raw < 124u ? nb_root[at + 1u] : ra;
    const uint32_t root = ra + (((rb - ra) >> 8) * frac);
    const int32_t *const ch = nb_chord[(c->chrd & 127u) >> 3], *const oc = nb_oct[c->octv & 7u];
    const int32_t depth = (int32_t)ddepth[dr] * 256;
    const int32_t volt = nb_volt[c->volt & 127u];
    for (unsigned v = 0; v < nv; ++v) {
        const unsigned cr = v >> 1;
        const int32_t tgt = ((int32_t)ch[cr] + oc[cr]) * 16;
        if (first || v >= k->nv) k->gl[v] = tgt;
        else k->gl[v] += (tgt - k->gl[v]) >> 7;
        const int32_t side = sidec[cr];
        const int32_t off = k->gl[v] + ((v & 1u) ? side : -side) + ((k->wd[v] * depth) >> 15);
        const uint32_t i = cmul(root, off);
        const int32_t d = (int32_t)(i >> 16) | 1;
        k->inc[v] = i, k->dt[v] = d, k->rcp[v] = (int32_t)(0x7fffffffu / (uint32_t)d);
        k->fm[v] = (d * volt) >> 15;
    }
    if (first || nv > k->nv) for (unsigned i = (first ? 0u : k->nv >> 1); i < nc; ++i) k->g[i] = first ? k->fr.gt[i] : 0;
    k->nv = (uint8_t)nv;
    k->sinc = root >> 1;
    k->sdt = (int32_t)(k->sinc >> 16) | 1, k->srcp = (int32_t)(0x7fffffffu / (uint32_t)k->sdt);
    static const int32_t subk[3] = {28600, 49300, 73000};
    k->fr.subt = (c->sub & 1u) ? subk[nc - 1u] : 0;
    k->fr.tone = nb_tone[c->tone & 127u];
    static const int32_t ginv[3] = {12962, 16773, 20367};
    k->fr.ngt = ((int32_t)((c->nois & 127u) * (c->nois & 127u)) * ginv[nc - 1u]) >> 15;
    {
        const unsigned d = c->crsh & 127u;
        k->fr.crush_shift = (int32_t)(d * 13u / 127u), k->fr.hold_len = (int32_t)(1u + d * 7u / 127u);
    }
    k->fr.widtht = (int32_t)(c->sprd & 127u) * 258;
    if (first) k->width = k->fr.widtht, k->subg = k->fr.subt;
}
static inline __attribute__((always_inline)) int32_t blep(uint32_t t, int32_t dt, int32_t rcp)
{
    if (t < (uint32_t)dt) {
        const int32_t x = (int32_t)((t * (uint32_t)rcp) >> 16);
        return 2 * x - ((x * x) >> 15) - 32768;
    }
    const uint32_t u = 65536u - t;
    if (u <= (uint32_t)dt) {
        const int32_t x = (int32_t)((u * (uint32_t)rcp) >> 16);
        return ((x * x) >> 15) - 2 * x + 32768;
    }
    return 0;
}
static inline __attribute__((always_inline)) void nb_voice(Nb *k, unsigned v, int32_t *mod, int32_t *acc, unsigned n,
                                                          int32_t g, const int32_t gd, const int fm_on)
{
    uint32_t ph = k->ph[v];
    const uint32_t inc = k->inc[v];
    const int32_t dt = k->dt[v], rcp = k->rcp[v], fm = k->fm[v];
    for (unsigned i = 0; i < n; ++i) {
        const uint32_t t = ph >> 16;
        const int32_t s = (int32_t)t - 32768 - blep(t, dt, rcp);
        if (fm_on) ph += inc + (uint32_t)(mod[i] * fm * 2);
        else ph += inc;
        g += gd;
        mod[i] = s, acc[i] += (s * (g >> 16)) >> 15;
    }
    k->ph[v] = ph;
}
static void nb_sub(Nb *k, int32_t *lb, int32_t *rb, unsigned n)
{
    uint32_t ph = k->sph;
    const uint32_t inc = k->sinc;
    const int32_t dt = k->sdt, rcp = k->srcp, gt = k->fr.subt;
    int32_t g = k->subg;
    for (unsigned i = 0; i < n; ++i) {
        const uint32_t t = ph >> 16;
        const int32_t s = (t < 32768u ? 32767 : -32767) + blep(t, dt, rcp) - blep((t - 32768u) & 0xffffu, dt, rcp);
        ph += inc;
        g += (gt - g) >> 6;
        const int32_t o = (s * (g >> 1)) >> 15;
        lb[i] += o, rb[i] += o;
    }
    k->sph = ph, k->subg = (g - gt < 64 && gt - g < 64) ? gt : g;
}
static inline __attribute__((always_inline)) void nb_out(Nb *k, const int32_t *lb, const int32_t *rb, int32_t *lo,
                                                        int32_t *ro, unsigned n, const int fading, const int crush)
{
    const int32_t a = k->fr.tone, gn = gain[(k->nv >> 1) - 1u];
    int32_t lpl = k->lp[0], lpr = k->lp[1], width = k->width, fade = k->fade;
    const int32_t wstep = (k->fr.widtht - width) >> 4;
    int32_t hl = k->hold_l, hr = k->hold_r;
    unsigned hn = k->hold_n;
    const int32_t sh = k->fr.crush_shift;
    const unsigned hlen = (unsigned)k->fr.hold_len;
    for (unsigned i = 0; i < n; ++i) {
        const int32_t l0 = (lb[i] * gn) >> 15, r0 = (rb[i] * gn) >> 15;
        lpl += ((l0 - lpl) * a) >> 15, lpr += ((r0 - lpr) * a) >> 15;
        width += wstep;
        const int32_t mid = (lpl + lpr) >> 1, side = (((lpl - lpr) >> 1) * width) >> 15;
        int32_t l = mid + side, r = mid - side;
        if (crush) {
            if (!hn) hl = (l >> sh) * (1 << sh), hr = (r >> sh) * (1 << sh), hn = hlen;
            --hn, l = hl, r = hr;
        }
        if (fading) fade += (32767 - fade) >> 10, l = (l * fade) >> 15, r = (r * fade) >> 15;
        lo[i] = clamp(l, -32767, 32767), ro[i] = clamp(r, -32767, 32767);
    }
    if (crush) k->hold_l = hl, k->hold_r = hr, k->hold_n = (uint8_t)hn;
    k->lp[0] = lpl, k->lp[1] = lpr;
    k->width = n == 16u ? k->fr.widtht : width;
    if (fading) k->fade = fade >= 32700 ? 32767 : fade;
}
static void nb_block(Nb *k, int32_t *lo, int32_t *ro, unsigned n)
{
    int32_t lb[16], rb[16], mod[16];
    if (k->ng || k->fr.ngt) {
        uint32_t r = k->nr;
        int32_t z1 = k->nz1;
        const int32_t g = k->ng;
        if (!r) r = 0x6d2b79f5u;
        for (unsigned i = 0; i < 16u; i += 4u) {
            r ^= r << 13, r ^= r >> 17, r ^= r << 5;
            const int32_t d = ((int32_t)r >> 16) - z1;
            z1 += (d >> 3) + (d >> 4);
            const int32_t s = (z1 * g) >> 11;
            int32_t *const pl = lb + i, *const pr = rb + i, *const pm = mod + i;
            const int32_t *const ps = k->ring + i;
            pl[0] = pr[0] = pl[1] = pr[1] = pl[2] = pr[2] = pl[3] = pr[3] = s;
            pm[0] = ps[0], pm[1] = ps[1], pm[2] = ps[2], pm[3] = ps[3];
        }
        k->nr = r, k->nz1 = z1;
        const int32_t dg = k->fr.ngt - g;
        k->ng = dg > -16 && dg < 16 ? k->fr.ngt : g + (dg >> 2);
    } else {
        for (unsigned i = 0; i < 16u; ++i) lb[i] = rb[i] = 0, mod[i] = k->ring[i];
        k->nz1 = 0;
    }
    const unsigned nv = k->nv;
    const int fm_on = k->fm[0] != 0;
    for (unsigned v = 0; v < nv; ++v) {
        const unsigned cr = v >> 1;
        const int32_t g0 = k->g[cr], diff = k->fr.gt[cr] - g0;
        int32_t *const acc = (v & 1u) ? rb : lb;
        if (fm_on) nb_voice(k, v, mod, acc, n, g0 << 16, diff * 512, 1);
        else nb_voice(k, v, mod, acc, n, g0 << 16, diff * 512, 0);
        if (v & 1u) k->g[cr] = g0 + ((diff * (int32_t)n) >> 7);
    }
    for (unsigned i = 0; i < 16u; ++i) k->ring[i] = i < n ? mod[i] : 0;
    if (k->fr.subt || k->subg) nb_sub(k, lb, rb, n);
    const int crush = k->fr.hold_len > 1 || k->fr.crush_shift;
    if (!crush) k->hold_n = 0;
    if (k->fade != 32767) { if (crush) nb_out(k, lb, rb, lo, ro, n, 1, 1); else nb_out(k, lb, rb, lo, ro, n, 1, 0); }
    else if (crush) nb_out(k, lb, rb, lo, ro, n, 0, 1);
    else nb_out(k, lb, rb, lo, ro, n, 0, 0);
}
static inline __attribute__((always_inline)) void nb_core(Nb *k, const NbControls *c, int16_t *left, int16_t *right,
                                                         volatile uint32_t *dst, unsigned n, int fresh)
{
    if (!k->ready) nb_frame(k, c, 1), k->ready = 1;
    else if (fresh) nb_frame(k, c, 0);
    if (n > 16u) n = 16u;
    int32_t lb[16], rb[16];
    nb_block(k, lb, rb, n);
    if (dst) for (unsigned i = 0; i < n; ++i) dst[2u * i] = (uint32_t)lb[i] << 16, dst[2u * i + 1u] = (uint32_t)rb[i] << 16;
    else for (unsigned i = 0; i < n; ++i) left[i] = (int16_t)lb[i], right[i] = (int16_t)rb[i];
}
void nb_render_part(Nb *k, const NbControls *c, int16_t *left, int16_t *right, unsigned n, int fresh)
{
    nb_core(k, c, left, right, 0, n, fresh);
}
void nb_render_out(Nb *k, const NbControls *c, volatile uint32_t *dst, unsigned n, int fresh)
{
    nb_core(k, c, 0, 0, dst, n, fresh);
}
