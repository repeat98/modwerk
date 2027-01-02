// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#include "pp_engine.h"
#define LEVEL 9830
#define INC_MAX 0x2e000000u
static int32_t clamp(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline __attribute__((always_inline)) uint32_t next(Pp *k)
{
    uint32_t x = k->rng;
    x ^= x << 13, x ^= x >> 17, x ^= x << 5;
    return k->rng = x;
}
void pp_reset(Pp *k)
{
    uint32_t *p = (uint32_t *)k;
    for (unsigned i = 0; i < sizeof *k / 4u; ++i) p[i] = 0;
    k->rng = 0x5a17c3e9u;
    k->cph[0] = k->cph[1] = next(k), k->mph = 0;
    k->modv = 32767, k->amg = 32767, k->pw = 32768;
    for (unsigned i = 0; i < 2u; ++i) k->wd[i] = k->wt[i] = (int32_t)next(k) >> 16;
}
static uint32_t expmul(uint32_t base, int32_t off)
{
    const int32_t oct = off >= 0 ? off / 192 : -((191 - off) / 192);
    const uint32_t t = pp_exp2[off - oct * 192];
    uint32_t v = (((base >> 16) * t) << 1) + (((base & 0xffffu) * t) >> 15);
    if (oct > 0) v = v > (INC_MAX >> oct) ? INC_MAX : v << oct;
    else if (oct < 0) v = oct <= -16 ? 0u : v >> -oct;
    return v < 4096u ? 4096u : v > INC_MAX ? INC_MAX : v;
}
static void retune(Pp *k)
{
    const unsigned m = k->fr.mode;
    int32_t off = (k->shv * k->fr.sh16) >> 15;
    if (m == 0u || m == 3u) off += (k->modv * k->fr.amt16) >> 15;
    for (unsigned c = 0; c < 2u; ++c) {
        const uint32_t v = expmul(k->fr.base[c], off);
        const int32_t dt = (int32_t)(v >> 16) | 1;
        k->inc[c] = v, k->dt[c] = dt, k->rcp[c] = (int32_t)(0x7fffffffu / (uint32_t)dt);
    }
    k->pw = m == 2u ? 32768 + ((k->modv * k->fr.pwq) >> 15) : 32768;
}
static int32_t am_target(const Pp *k)
{
    const unsigned m = k->fr.mode;
    return m == 1u || m == 3u ? 32767 - ((k->fr.amq * (32767 - k->modv)) >> 16) : 32767;
}
static void edge(Pp *k, int rising)
{
    const unsigned n = k->fr.n;
    if (rising) {
        k->shv = (int32_t)next(k) >> 16;
        if (n <= 1u) k->modv = 32767;
        else {
            k->step = (uint8_t)(k->step + 1u >= n ? 0u : k->step + 1u);
            k->modv = -32767 + (int32_t)k->step * 65534 / (int32_t)(n - 1u);
        }
    } else k->modv = -32767;
    retune(k);
}
static void pp_frame(Pp *k, const PpControls *c, int first)
{
    for (unsigned i = 0; i < 2u; ++i) {
        k->wd[i] += ((k->wt[i] - k->wd[i]) * 6) >> 14;
        if ((next(k) >> 23) < 1u) k->wt[i] = (int32_t)next(k) >> 16;
    }
    unsigned raw = c->ptch >> 8, frac = c->ptch & 255u;
    if (raw < 4u) raw = 4u, frac = 0;
    if (raw >= 124u) raw = 124u, frac = 0;
    /* PTCH in Flex's units (64 the octave's C, 5 a semitone) over the octave OCT picks: 60 table steps an octave */
    const unsigned at = 60u * (c->oct > PP_OCT_TOP ? PP_OCT_TOP : c->oct) + raw - 4u;
    const uint32_t ra = pp_root[at], rb = raw < 124u ? pp_root[at + 1u] : ra;
    const uint32_t root = ra + (((rb - ra) >> 8) * frac);
    const unsigned dm = c->detn & 127u;
    const uint32_t half = pp_detn[dm] >> 1;
    for (unsigned ch = 0; ch < 2u; ++ch) {
        const int32_t drift = ((((int32_t)(root >> 10) * (k->wd[ch] >> 5)) >> 7) * (int32_t)dm) >> 7;
        k->fr.base[ch] = (ch ? root + half : root - half) + (uint32_t)drift;
    }
    k->fr.minc = pp_rate[c->rng & 1u][c->rate & 127u];
    const int32_t a = c->amt & 127u;
    k->fr.amt16 = pp_amt[a], k->fr.sh16 = pp_sh[c->sh & 127u];
    k->fr.amq = a * 258, k->fr.pwq = a * 232;
    k->fr.mode = (uint8_t)(c->mode & 3u);
    k->fr.n = (uint8_t)(1u + (c->divd & 127u) / 16u);
    if (k->step >= k->fr.n) k->step = 0;
    if (k->fr.n == 1u && k->modv != 32767 && k->modv != -32767) k->modv = 32767;
    k->fr.noise = ((int32_t)(c->nois > 16u ? 16u : c->nois) * 1024 * LEVEL) >> 15;
    k->fr.tone = pp_tone[c->tone & 127u];
    k->fr.widtht = (int32_t)(c->sprd & 127u) * 258;
    if (first) k->width = k->fr.widtht;
    retune(k);
    if (first) k->amg = am_target(k);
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
static inline __attribute__((always_inline)) void pp_osc(Pp *k, int32_t *lb, int32_t *rb, unsigned n, const int noise_on,
                                                        const int pwm, const int am)
{
    uint32_t mph = k->mph, cl = k->cph[0], cr = k->cph[1];
    const uint32_t minc = k->fr.minc;
    const unsigned square = k->fr.n == 1u;
    uint32_t il = k->inc[0], ir = k->inc[1];
    int32_t dl = k->dt[0], dr = k->dt[1], rl = k->rcp[0], rr = k->rcp[1];
    uint32_t pw = pwm ? (uint32_t)k->pw : 32768u;
    int32_t amg = k->amg, amt_t = am_target(k);
    const int32_t noise = k->fr.noise;
    for (unsigned i = 0; i < n; ++i) {
        const uint32_t prev = mph;
        mph += minc;
        if (mph < prev || (square && ((prev ^ mph) & 0x80000000u))) {
            k->cph[0] = cl, k->cph[1] = cr;
            edge(k, mph < prev);
            il = k->inc[0], ir = k->inc[1], dl = k->dt[0], dr = k->dt[1], rl = k->rcp[0], rr = k->rcp[1];
            if (pwm) pw = (uint32_t)k->pw;
            if (am) amt_t = am_target(k);
        }
        const uint32_t tl = cl >> 16, tr = cr >> 16;
        cl += il, cr += ir;
        int32_t sl = (tl < pw ? 32767 : -32767) + blep(tl, dl, rl) - blep((tl - pw) & 0xffffu, dl, rl);
        int32_t sr = (tr < pw ? 32767 : -32767) + blep(tr, dr, rr) - blep((tr - pw) & 0xffffu, dr, rr);
        if (am) {
            amg += (amt_t - amg) >> 5;
            const int32_t g = (amg * LEVEL) >> 15;
            sl = (sl * g) >> 15, sr = (sr * g) >> 15;
        } else sl = (sl * LEVEL) >> 15, sr = (sr * LEVEL) >> 15;
        if (noise_on) {
            const uint32_t z = next(k);
            sl += ((int32_t)(int16_t)(z >> 16) * noise) >> 15, sr += ((int32_t)(int16_t)z * noise) >> 15;
        }
        lb[i] = sl, rb[i] = sr;
    }
    k->mph = mph, k->cph[0] = cl, k->cph[1] = cr;
    if (am) k->amg = amg;
}
static inline __attribute__((always_inline)) void pp_out(Pp *k, int32_t *lb, int32_t *rb, unsigned n, const int dc,
                                                        const int fading)
{
    const int32_t a = k->fr.tone;
    int32_t lpl = k->lp[0], lpr = k->lp[1], dcl = k->dc[0], dcr = k->dc[1];
    int32_t width = k->width;
    const int32_t wstep = (k->fr.widtht - width) >> 4;
    int32_t fade = k->fade;
    for (unsigned i = 0; i < n; ++i) {
        lpl += ((lb[i] - lpl) * a) >> 15, lpr += ((rb[i] - lpr) * a) >> 15;
        int32_t l = lpl, r = lpr;
        if (dc) {
            dcl += ((l * 256) - dcl) >> 8, dcr += ((r * 256) - dcr) >> 8;
            l -= dcl >> 8, r -= dcr >> 8;
        }
        width += wstep;
        const int32_t mid = (l + r) >> 1, side = (((l - r) >> 1) * width) >> 15;
        l = mid + side, r = mid - side;
        if (fading) fade += (32767 - fade) >> 10, l = (l * fade) >> 15, r = (r * fade) >> 15;
        lb[i] = clamp(l, -32767, 32767), rb[i] = clamp(r, -32767, 32767);
    }
    k->lp[0] = lpl, k->lp[1] = lpr;
    if (dc) k->dc[0] = dcl, k->dc[1] = dcr;
    else k->dc[0] = k->dc[1] = 0;
    k->width = n == 16u ? k->fr.widtht : width;
    if (fading) k->fade = fade >= 32700 ? 32767 : fade;
}
static void pp_block(Pp *k, int32_t *lb, int32_t *rb, unsigned n)
{
    const unsigned m = k->fr.mode, nz = k->fr.noise != 0;
    const int am = m == 1u || m == 3u || k->amg != 32767;
    if (!am && k->amg != 32767) k->amg = 32767;
    if (m == 2u) { if (nz) pp_osc(k, lb, rb, n, 1, 1, 0); else pp_osc(k, lb, rb, n, 0, 1, 0); }
    else if (am) { if (nz) pp_osc(k, lb, rb, n, 1, 0, 1); else pp_osc(k, lb, rb, n, 0, 0, 1); }
    else { if (nz) pp_osc(k, lb, rb, n, 1, 0, 0); else pp_osc(k, lb, rb, n, 0, 0, 0); }
    const int fading = k->fade != 32767;
    if (m == 2u) { if (fading) pp_out(k, lb, rb, n, 1, 1); else pp_out(k, lb, rb, n, 1, 0); }
    else { if (fading) pp_out(k, lb, rb, n, 0, 1); else pp_out(k, lb, rb, n, 0, 0); }
}
static inline __attribute__((always_inline)) void pp_core(Pp *k, const PpControls *c, int16_t *left, int16_t *right,
                                                         volatile uint32_t *dst, unsigned n, int fresh)
{
    if (!k->ready) pp_frame(k, c, 1), k->ready = 1;
    else if (fresh) pp_frame(k, c, 0);
    if (n > 16u) n = 16u;
    int32_t lb[16], rb[16];
    pp_block(k, lb, rb, n);
    if (dst) for (unsigned i = 0; i < n; ++i) dst[2u * i] = (uint32_t)lb[i] << 16, dst[2u * i + 1u] = (uint32_t)rb[i] << 16;
    else for (unsigned i = 0; i < n; ++i) left[i] = (int16_t)lb[i], right[i] = (int16_t)rb[i];
}
void pp_render_part(Pp *k, const PpControls *c, int16_t *left, int16_t *right, unsigned n, int fresh)
{
    pp_core(k, c, left, right, 0, n, fresh);
}
void pp_render_out(Pp *k, const PpControls *c, volatile uint32_t *dst, unsigned n, int fresh)
{
    pp_core(k, c, 0, 0, dst, n, fresh);
}
