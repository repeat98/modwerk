// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include "fd_engine.h"
#ifndef FD_FULL_DIST
#define FD_FULL_DIST 0
#endif
static int32_t clamp(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static uint32_t next(Fd *k)
{
    uint32_t x = k->rng;
    x ^= x << 13, x ^= x >> 17, x ^= x << 5;
    return k->rng = x;
}
static int32_t noise(Fd *k) { return (int32_t)next(k) >> 16; }
static inline __attribute__((always_inline)) int32_t sine(uint32_t ph)
{
    const unsigned i = ph >> 22;
    const int32_t a = fd_sine[i], b = fd_sine[i + 1];
    return a + (((b - a) * (int32_t)((ph >> 7) & 0x7fffu)) >> 15);
}
#define sine_mod sine
static inline __attribute__((always_inline)) int32_t sine_fb(uint32_t ph) { return fd_sine[ph >> 22]; }
static inline __attribute__((always_inline)) int32_t smoothstep(int32_t x)
{
    x = clamp(x, -32767, 32767);
    const int32_t x2 = (x * x) >> 15, x3 = (x2 * x) >> 15;
    return (3 * x - x3) >> 1;
}
void fd_reset(Fd *k)
{
    uint32_t *p = (uint32_t *)k;
    for (unsigned i = 0; i < sizeof *k / 4u; ++i) p[i] = 0;
    k->rng = 0x2f6b9d71u;
    for (unsigned i = 0; i < FD_PAIRS; ++i) k->cph[i] = next(k), k->mph[i] = next(k);
    for (unsigned i = 0; i < FD_WALK; ++i) k->wd[i] = k->wt[i] = noise(k);
    k->r1q = k->r2q = -1;
}
static const int16_t cmul[FD_PAIRS] = { 0, -256, 435, -589 };
static const int16_t mmul[FD_PAIRS] = { 179, -333, 512, -154 };
#define SMOOTH 3
static int32_t ramp(int32_t *cur, int32_t target, int first)
{
    const int32_t diff = target - *cur;
    if (first) { *cur = target; return 0; }
    return (diff >> SMOOTH) >> 4;
}
#ifndef FD_DSH
#define FD_DSH 5
#endif
static int32_t ramp_slow(int32_t *cur, int32_t target, int first)
{
    const int32_t diff = target - *cur;
    if (first || !diff) { *cur = target; return 0; }
    const int32_t s = (diff >> FD_DSH) >> 4;
    return s ? s : diff > 0 ? 1 : -1;
}
static __attribute__((noinline)) void fd_frame(Fd *k, const FdControls *c, int first, const unsigned slow)
{
    const int32_t mv = c->move & 127u;
    const int32_t rate = 4 + (mv >> 1);
    const uint32_t chance = 1u + ((uint32_t)mv >> 4);
    for (unsigned i = (k->wph = (uint8_t)((k->wph + 1u) & 3u)); i < FD_WALK; i += 4u) {
        k->wd[i] += ((k->wt[i] - k->wd[i]) * rate) >> (14u - slow);
        if ((next(k) >> 22) < chance << slow) k->wt[i] = noise(k);
    }
    const int32_t drift = mv ? 4 + (mv >> 1) : 0;
    {
        const int32_t pos = ((int32_t)(c->rtio & 127u) << 8) | c->rtio_frac;
        const unsigned idx = (unsigned)pos >> 11;
        const int32_t f = pos & 2047;
        const int32_t t1 = fd_ratio1[idx] + (((fd_ratio1[idx + 1] - fd_ratio1[idx]) >> 4) * f >> 7);
        const int32_t t2 = fd_ratio2[idx] + (((fd_ratio2[idx + 1] - fd_ratio2[idx]) >> 4) * f >> 7);
        if (k->r1q < 0) k->r1q = t1, k->r2q = t2;
        else k->r1q += (t1 - k->r1q) >> (8u - slow), k->r2q += (t2 - k->r2q) >> (8u - slow);
    }
    unsigned raw = c->ptch >> 8, frac = c->ptch & 255u;
    if (raw < 4u) raw = 4u, frac = 0;
    if (raw >= 124u) raw = 124u, frac = 0;
    /* PTCH in Flex's units (64 the octave's C, 5 a semitone) over the octave OCT picks: 60 table steps an octave */
    const unsigned at = 60u * (c->oct > FD_OCT_TOP ? FD_OCT_TOP : c->oct) + raw - 4u;
    const uint32_t ra = fd_root_inc[at], rb = raw < 124u ? fd_root_inc[at + 1u] : ra;
    const uint32_t root = ra + (((rb - ra) >> 8) * frac);
    const uint32_t beat = (c->brng ? fd_beat_wide : fd_beat_fine)[c->beat & 127u];
    const int32_t beat8 = (int32_t)(beat >> 8);
    const int32_t dq_user = (int32_t)fd_dept[c->dept & 127u] << 8;
    const int32_t fb_user = (int32_t)fd_fb[c->fdbk & 127u];
    const unsigned np = (c->voic & 3u) + 1u;
    for (unsigned p = 0; p < np; ++p) {
        const int32_t rq = p < 2u ? k->r1q : k->r2q;
        const int32_t dc = ((((int32_t)(root >> 8) * (k->wd[p] >> 4)) >> 11) * drift) >> 5;
        k->fr.cinc[p] = root + (uint32_t)(beat8 * cmul[p]) + (uint32_t)dc;
        const uint32_t mbase = (root >> 10) * ((uint32_t)rq >> 10);
        const int32_t dm = ((((int32_t)(mbase >> 12) * (k->wd[4 + p] >> 4)) >> 7) * drift) >> 5;
        uint32_t minc = mbase + (uint32_t)(beat8 * mmul[p]) + (uint32_t)dm;
        if (minc < 4096u) minc = 4096u;
        k->fr.minc[p] = minc;
        if (first || np != k->fr.np || p == k->wph) {
            const uint32_t q = 0x48000000u / ((minc >> 6) | 1u);
            k->lim[p] = q > 64u ? (int32_t)((((q - 64u) * 163u) >> 8) << 8) : 0;
        }
        const int32_t lim = k->lim[p];
        int32_t dq = (dq_user >> 8) * (256 + ((-(k->wd[8 + p] >> 8) * mv) >> 7));
        dq = dq < lim ? dq : lim;
        k->fr.dqt[p] = dq, k->fr.fbt[p] = fb_user << 4;
        k->fr.dqd[p] = ramp_slow(&k->dqs[p], dq, first);
        k->fr.fbsd[p] = ramp_slow(&k->fbs_s[p], fb_user << 4, first);
    }
    if (first || np != k->fr.np || k->fr.fading) {
        const unsigned nl = (np + 1u) >> 1, nrr = np >> 1;
        unsigned nr = 0;
        int fading = 0;
        for (unsigned p = 0; p < FD_PAIRS; ++p) {
            const int32_t tgt = p >= np ? 0 : ((p & 1u) ? nrr : nl) >= 2u ? 16384 : 32767;
            if (first) k->pg[p] = tgt;
            const int32_t diff = tgt - k->pg[p];
            const int32_t s = diff > 512 ? 512 : diff < -512 ? -512 : diff;
            k->fr.pgd[p] = s, k->fr.pgt[p] = tgt;
            if (s) fading = 1;
            if (tgt || k->pg[p]) nr = p + 1u;
        }
        const int32_t mt = np == 1u ? 32767 : 0;
        if (first) k->mono = mt;
        const int32_t md = mt - k->mono;
        k->fr.monod = md > 512 ? 512 : md < -512 ? -512 : md, k->fr.monot = mt;
        if (k->fr.monod) fading = 1;
        k->fr.nr = (uint8_t)nr, k->fr.fading = (uint8_t)fading;
    }
    k->fr.np = (uint8_t)np;
    k->fr.fbi = (uint8_t)((c->fdbk & 127u) < 48u);
    k->fr.width = (int32_t)(c->sprd & 127u) * 258;
    const unsigned d = c->dist & 127u, t = c->dtyp & 3u;
    const uint32_t dkey = d | t << 8;
    if (!first && dkey == k->dkey && !(k->fr.drived | k->fr.compd | k->fr.mixd)) return;
    k->dkey = dkey;
    const int32_t drive = (int32_t)fd_drive[d] << 8;
    const int32_t comp = (t == 2u ? 4096 : (int32_t)fd_comp[t == 3u ? 2u : t][d]) << 4;
    const int32_t mix = (t < 2u && d < 8u ? (int32_t)d * 512 : 4096) << 4;
    k->fr.drived = ramp(&k->drive_s, drive, first);
    k->fr.compd = ramp(&k->comp_s, comp, first);
    if (mix - k->mix_s < 128 && mix > k->mix_s) k->mix_s = mix;
    k->fr.mixd = ramp(&k->mix_s, mix, first);
    k->fr.bias = (int32_t)d * 140;
    k->fr.crush_shift = (int32_t)(d * 13u / 127u);
    k->fr.hold_len = (uint8_t)(1u + d * 7u / 127u);
}
static inline __attribute__((always_inline)) void fd_pair(Fd *k, unsigned p, int32_t *acc, unsigned n, const int self,
                                                          const int add, const int gain)
{
    int32_t g = gain ? k->pg[p] : 0;
    const int32_t gd = gain ? k->fr.pgd[p] >> 3 : 0;
    uint32_t mph = k->mph[p], cph = k->cph[p];
    const uint32_t minc = k->fr.minc[p] << 1, cinc = k->fr.cinc[p] << 1;
    int32_t dq = k->dqs[p];
    const int32_t dqd = k->fr.dqd[p] * 2;
    int32_t fs = self == 2 ? k->fbs_s[p] : k->fbs_s[p] >> 4;
    const int32_t fsd = k->fr.fbsd[p] * 2;
    int32_t y = k->fy[p];
    const int16_t *const stab = k->fr.fbi ? fd_sine4k : fd_sine;
    const unsigned fsh = k->fr.fbi ? 20u : 22u;
    for (unsigned i = 0; i < n; ++i) {
        mph += minc, cph += cinc, dq += dqd;
        int32_t m;
        if (self == 2) { const uint32_t x = mph + ((uint32_t)((y >> 1) * fs) << 2); m = stab[x >> fsh]; y += (m - y) >> 1, fs += fsd; }
        else if (self) { const uint32_t x = mph + ((uint32_t)(y * fs) << 5); m = stab[x >> fsh]; y += (m - y) >> 1; }
        else m = sine_mod(mph);
        int32_t o = sine(cph + ((uint32_t)(m * (dq >> 3)) << 4));
        if (gain) g += gd, o = (o * g) >> 15;
        if (add) acc[i] += o; else acc[i] = o;
    }
    const int32_t dqt = k->fr.dqt[p];
    if (dqd > 0 ? dq > dqt : dqd < 0 && dq < dqt) dq = dqt;
    int32_t f = k->fbs_s[p] + fsd * (int32_t)n;
    const int32_t ft = k->fr.fbt[p];
    if (k->fr.fbsd[p] > 0 ? f > ft : k->fr.fbsd[p] < 0 && f < ft) f = ft;
    k->mph[p] = mph, k->cph[p] = cph, k->dqs[p] = dq, k->fy[p] = y, k->fbs_s[p] = f;
    if (gain) {
        const int32_t s = k->fr.pgd[p], t = k->fr.pgt[p];
        int32_t v = k->pg[p] + s;
        if (s > 0 ? v > t : s < 0 && v < t) v = t;
        k->pg[p] = v;
    }
}
static __attribute__((noinline)) void pair_0(Fd *k, unsigned p, int32_t *acc, unsigned n) { fd_pair(k, p, acc, n, 0, 1, 0); }
static __attribute__((noinline)) void pair_1(Fd *k, unsigned p, int32_t *acc, unsigned n) { fd_pair(k, p, acc, n, 1, 1, 0); }
static __attribute__((noinline)) void pair_2(Fd *k, unsigned p, int32_t *acc, unsigned n) { fd_pair(k, p, acc, n, 2, 1, 0); }
static __attribute__((noinline)) void pair_0g(Fd *k, unsigned p, int32_t *acc, unsigned n) { fd_pair(k, p, acc, n, 0, 1, 1); }
static __attribute__((noinline)) void pair_2g(Fd *k, unsigned p, int32_t *acc, unsigned n) { fd_pair(k, p, acc, n, 2, 1, 1); }
static __attribute__((noinline)) void fd_pairs(Fd *k, int32_t *lb, int32_t *rb, unsigned n)
{
    const unsigned nr = k->fr.nr;
    for (unsigned i = 0; i < n; ++i) lb[i] = 0, rb[i] = 0;
    for (unsigned p = 0; p < nr; ++p) {
        int32_t *const acc = (p & 1u) ? rb : lb;
        const int self = k->fr.fbsd[p] ? 2 : (k->fbs_s[p] >> 4) ? 1 : 0;
        if (!self) k->fy[p] = 0;
        if (k->fr.fading) { if (self) pair_2g(k, p, acc, n); else pair_0g(k, p, acc, n); }
        else if (self == 1) pair_1(k, p, acc, n);
        else if (self) pair_2(k, p, acc, n);
        else pair_0(k, p, acc, n);
    }
}
static inline __attribute__((always_inline)) void fd_dist(Fd *k, int32_t *lb, int32_t *rb, unsigned n, const unsigned dtyp,
                                                          const int hf, const int clean)
{
    const unsigned np = k->fr.np, fading = k->fr.fading, rb_on = k->fr.nr > 1u;
    const int sl = !fading && np >= 3u, sr = !fading && np >= 4u;
    int32_t mono = k->mono;
    const int32_t monod = k->fr.monod >> (4 - hf);
    const int32_t bias = k->fr.bias;
    int32_t width = k->width_s;
    const int32_t wstep = n ? ((k->fr.width - width) >> 3) / (int32_t)n : 0;
    const int32_t sb = dtyp == 1u ? smoothstep(bias) : 0;
    int32_t dcl = k->dcl, dcr = k->dcr, holdl = k->hold_l, holdr = k->hold_r;
    int32_t drive = k->drive_s, mix = k->mix_s;
    const int32_t drived = k->fr.drived * (1 << hf), mixd = k->fr.mixd * (1 << hf);
    unsigned hold_n = k->hold_n;
    const int32_t comp1 = k->comp_s + k->fr.compd * (int32_t)(n << hf);
    int32_t fade1 = k->fade;
    for (unsigned i = 0; i < n << hf; i += 4u) fade1 += ((20000 << 8) - fade1) >> 11;
    int32_t g = ((k->comp_s >> 4) * (k->fade >> 8)) >> 12;
    const int32_t g1 = ((comp1 >> 4) * (fade1 >> 8)) >> 12;
    const int32_t gd = n == 16u ? (g1 - g) >> 4 : n == 8u ? (g1 - g) >> 3 : n ? (g1 - g) / (int32_t)n : 0;
    for (unsigned i = 0; i < n; ++i) {
        int32_t l = lb[i] >> sl, r;
        if (fading) mono += monod, r = (rb_on ? rb[i] : 0) + ((l * mono) >> 15);
        else r = np > 1u ? rb[i] >> sr : l;
        {
            width += wstep;
            const int32_t mid = (l + r) >> 1, side = (((l - r) >> 1) * width) >> 15;
            l = mid + side, r = mid - side;
        }
        if (clean) {
        } else if (dtyp <= 1u) {
            drive += drived, mix += mixd;
            const int32_t dr = drive >> 5;
            int32_t wl, wr;
            if (dtyp == 0u) wl = sine((uint32_t)((l * dr) >> 11) << 15), wr = sine((uint32_t)((r * dr) >> 11) << 15);
            else wl = smoothstep(((l * dr) >> 11) + bias) - sb, wr = smoothstep(((r * dr) >> 11) + bias) - sb;
            const int32_t w = mix >> 4;
            if (w >= 4096) l = wl, r = wr;
            else l += ((wl - l) * w) >> 12, r += ((wr - r) * w) >> 12;
        } else if (dtyp == 2u) {
            if (hold_n == 0u) {
                const int32_t sh = k->fr.crush_shift;
                holdl = (l >> sh) * (1 << sh), holdr = (r >> sh) * (1 << sh);
                hold_n = k->fr.hold_len;
            }
            --hold_n;
            l = holdl, r = holdr;
        } else {
            drive += drived;
            const int32_t dr = drive >> 5;
            l = clamp((l * dr) >> 11, -32767, 32767), r = clamp((r * dr) >> 11, -32767, 32767);
        }
        dcl += ((l * 256) - dcl) >> (8 - hf), dcr += ((r * 256) - dcr) >> (8 - hf);
        l -= dcl >> 8, r -= dcr >> 8;
        g += gd;
        lb[i] = clamp((l * g) >> 15, -32767, 32767), rb[i] = clamp((r * g) >> 15, -32767, 32767);
    }
    k->dcl = dcl, k->dcr = dcr, k->hold_l = holdl, k->hold_r = holdr, k->hold_n = (uint8_t)hold_n;
    k->drive_s = clean || dtyp == 2u ? k->drive_s + drived * (int32_t)n : drive;
    k->mix_s = !clean && dtyp <= 1u ? mix : k->mix_s + mixd * (int32_t)n;
    k->comp_s = comp1, k->fade = fade1;
    k->width_s = (width - k->fr.width < 8 && k->fr.width - width < 8) ? k->fr.width : width;
    if (fading) {
        const int32_t s = k->fr.monod, t = k->fr.monot;
        int32_t v = k->mono + s;
        if (s > 0 ? v > t : s < 0 && v < t) v = t;
        k->mono = v;
    }
}
static inline __attribute__((always_inline)) void fd_up(int32_t *b, int32_t *last, unsigned m)
{
    int32_t cur = b[m - 1u];
    const int32_t first = *last;
    *last = cur;
    for (unsigned i = m; i-- > 0u;) {
        const int32_t prev = i ? b[i - 1u] : first;
        b[2u * i + 1u] = cur, b[2u * i] = (prev + cur) >> 1;
        cur = prev;
    }
}
static __attribute__((noinline)) void fd_block(Fd *k, const FdControls *c, int32_t *lb, int32_t *rb, unsigned n)
{
    const unsigned m = (n + 1u) >> 1, two = k->fr.nr > 1u, d = c->dtyp & 3u;
    if (!m) return;
    const int clean = d <= 1u && k->mix_s < 128 && !k->fr.mixd;
    if (d == 2u || (FD_FULL_DIST && !clean)) {
        fd_up(lb, &k->ul, m);
        if (two) fd_up(rb, &k->ur, m); else k->ur = 0;
        if (d == 0u) fd_dist(k, lb, rb, n, 0, 0, 0);
        else if (d == 1u) fd_dist(k, lb, rb, n, 1, 0, 0);
        else if (d == 2u) fd_dist(k, lb, rb, n, 2, 0, 0);
        else fd_dist(k, lb, rb, n, 3, 0, 0);
        k->vl = lb[n - 1u], k->vr = rb[n - 1u];
    } else {
        k->ul = lb[m - 1u], k->ur = two ? rb[m - 1u] : 0;
        if (clean) fd_dist(k, lb, rb, m, 0, 1, 1);
        else if (d == 0u) fd_dist(k, lb, rb, m, 0, 1, 0);
        else if (d == 1u) fd_dist(k, lb, rb, m, 1, 1, 0);
        else fd_dist(k, lb, rb, m, 3, 1, 0);
        fd_up(lb, &k->vl, m), fd_up(rb, &k->vr, m);
    }
}
static int settled(const Fd *k, const FdControls *c)
{
    return (c->dtyp & 3u) != 2u && ((c->dtyp & 3u) == 3u || k->mix_s < 128 || k->mix_s >= 65536) && !(k->fr.mixd | k->fr.compd | k->fr.drived) && !k->fr.fading
        && (uint32_t)(k->fr.width - k->width_s + 63) < 127u && !(((20000 << 8) - k->fade) >> 11);
}
static inline __attribute__((always_inline)) void fd_quiet(Fd *k, const int32_t *lb, const int32_t *rb, volatile uint32_t *dst,
                                                           const unsigned kind)
{
    const int32_t dr = k->drive_s >> 5, bias = k->fr.bias, sb = kind == 1u ? smoothstep(bias) : 0;
    const unsigned np = k->fr.np;
    const int sl = np >= 3u, sr = np >= 4u;
    const int32_t width = k->width_s, g = ((k->comp_s >> 4) * (k->fade >> 8)) >> 12;
    int32_t dcl = k->dcl, dcr = k->dcr, pl = k->vl, pr = k->vr;
    k->ul = lb[7], k->ur = rb[7];
    if (np < 2u) rb = lb;
    for (const int32_t *const e = lb + 8; lb != e;) {
        int32_t l = *lb++ >> sl, r = *rb++ >> sr;
        const int32_t mid = (l + r) >> 1, side = (((l - r) >> 1) * width) >> 15;
        l = mid + side, r = mid - side;
        if (kind == 0u) l = sine((uint32_t)((l * dr) >> 11) << 15), r = sine((uint32_t)((r * dr) >> 11) << 15);
        else if (kind == 1u) l = smoothstep(((l * dr) >> 11) + bias) - sb, r = smoothstep(((r * dr) >> 11) + bias) - sb;
        else if (kind == 3u) l = clamp((l * dr) >> 11, -32767, 32767), r = clamp((r * dr) >> 11, -32767, 32767);
        dcl += ((l * 256) - dcl) >> 7, dcr += ((r * 256) - dcr) >> 7;
        l = clamp(((l - (dcl >> 8)) * g) >> 15, -32767, 32767), r = clamp(((r - (dcr >> 8)) * g) >> 15, -32767, 32767);
        dst[0] = (uint32_t)((pl + l) >> 1) << 16, dst[1] = (uint32_t)((pr + r) >> 1) << 16;
        dst[2] = (uint32_t)l << 16, dst[3] = (uint32_t)r << 16;
        dst += 4, pl = l, pr = r;
    }
    k->dcl = dcl, k->dcr = dcr, k->vl = pl, k->vr = pr;
}
static __attribute__((noinline)) void quiet_fold(Fd *k, const int32_t *l, const int32_t *r, volatile uint32_t *d) { fd_quiet(k, l, r, d, 0); }
static __attribute__((noinline)) void quiet_asym(Fd *k, const int32_t *l, const int32_t *r, volatile uint32_t *d) { fd_quiet(k, l, r, d, 1); }
static __attribute__((noinline)) void quiet_hard(Fd *k, const int32_t *l, const int32_t *r, volatile uint32_t *d) { fd_quiet(k, l, r, d, 3); }
static __attribute__((noinline)) void quiet_clean(Fd *k, const int32_t *l, const int32_t *r, volatile uint32_t *d) { fd_quiet(k, l, r, d, 4); }
static inline __attribute__((always_inline)) void fd_core(Fd *k, const FdControls *c, int16_t *left, int16_t *right,
                                                         volatile uint32_t *dst, unsigned n, int fresh)
{
    if (!k->ready) fd_frame(k, c, 1, 0), k->ready = 1;
    else if (fresh == 2 && !k->fr.fading) { if (!(++k->half & 3u)) fd_frame(k, c, 0, 2); }
    else if (fresh) fd_frame(k, c, 0, 0);
    if (n > 16u) n = 16u;
    int32_t lb[16], rb[16];
    fd_pairs(k, lb, rb, (n + 1u) >> 1);
    if (dst && n == 16u && settled(k, c)) {
        const unsigned d = c->dtyp & 3u;
        if (d == 3u) quiet_hard(k, lb, rb, dst);
        else if (k->mix_s < 128) quiet_clean(k, lb, rb, dst);
        else if (d) quiet_asym(k, lb, rb, dst);
        else quiet_fold(k, lb, rb, dst);
        return;
    }
    fd_block(k, c, lb, rb, n);
    if (dst) for (unsigned i = 0; i < n; ++i) dst[2u * i] = (uint32_t)lb[i] << 16, dst[2u * i + 1u] = (uint32_t)rb[i] << 16;
    else for (unsigned i = 0; i < n; ++i) left[i] = (int16_t)lb[i], right[i] = (int16_t)rb[i];
}
void fd_render_part(Fd *k, const FdControls *c, int16_t *left, int16_t *right, unsigned n, int fresh)
{
    fd_core(k, c, left, right, 0, n, fresh);
}
void fd_render_out(Fd *k, const FdControls *c, volatile uint32_t *dst, unsigned n, int fresh)
{
    fd_core(k, c, 0, 0, dst, n, fresh);
}
