// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#define ZMAX 512u
#define XFMAX 96u
#define XF 32u
#define KEY0 36
#define KEYS 64
#define NC (KEYS + 1)
#define GUARD 64u
#define SILENT 1024u
#define WSEC 17u
#define ST_REC(s) (0x46c90a78u + 44u * (s))
#define ST_SET(s) (0x100d5b30u + 1096u * (s))
struct zone { uint32_t clus, data, frames, off, ls, le, vstart, body, vframes, factor, hold, decay, frozen, len, loop, keys[2]; uint16_t gain; uint8_t ch, width, looped, slot, xf, root; };
static struct zone zones[ZMAX];
static int16_t xfade[XFMAX][XF * 2u];
static uint8_t zones_ready;
uint8_t sf_on[132];
static uint16_t sf_base[129];
static uint8_t sf_n[129], sf_ch[129];
static uint8_t sf_xlist[NC], sf_xnew;
static uint32_t sf_gen = 1, sf_total[129], sf_bytes[129];
const char sf_types[] = "WAV;AIFF;AIF;AIFC;SFZ;ELMULTI";
static uint8_t sf_vel[129] __attribute__((section(".data"))) = {0}, sf_layers[129];
static int sf_v = 127;
#define NOLIB __attribute__((used, noinline, optimize("no-tree-loop-distribute-patterns")))
NOLIB void *memcpy(void *d, const void *s, __SIZE_TYPE__ n) { char *a = d; const char *b = s; while (n--) *a++ = *b++; return d; }
NOLIB void *memset(void *d, int c, __SIZE_TYPE__ n) { char *a = d; while (n--) *a++ = (char)c; return d; }
#include "multi_pow2.h"
static uint32_t pow2ms(int32_t x)
{
    int oct = 0;
    while (x < 0) x += 12000, --oct;
    while (x >= 12000) x -= 12000, ++oct;
    unsigned i = (unsigned)x / 250u, f = (unsigned)x % 250u;
    uint32_t v = pow2q[i] + (pow2q[i + 1] - pow2q[i]) * f / 250u;
    if (oct > 5) oct = 5;
    if (oct < -16) return 0;
    return oct >= 0 ? (v >> 8) << oct : (v >> 8) >> -oct;
}
static int up(int c) { return c >= 'a' && c <= 'z' ? c - 32 : c == '\\' ? '/' : c; }
static int same(const char *a, const char *b) { while (*a && up(*a) == up(*b)) ++a, ++b; return up(*a) == up(*b); }
struct rd { uint32_t gen, clus, sec0, nsec; };
#define WLOAD 9u
static struct rd rds[4];
#ifdef HOST
#define NOCACHE 0u
#else
#define NOCACHE 0x08000000u
#endif
static uintptr_t pushed_at;
static uint8_t rd_raw[2u * (WSEC + WLOAD) * 512u + 64u];
static uint32_t rd_cap(const struct rd *r) { return r < rds + 2 ? WSEC : WLOAD; }
static uint8_t *rd_buf(struct rd *r)
{
    unsigned i = (unsigned)(r - rds);
    return (uint8_t *)(((((uintptr_t)rd_raw + 63u) & ~(uintptr_t)63u) + (i < 2u ? i * WSEC : 2u * WSEC + (i - 2u) * WLOAD) * 512u) | NOCACHE);
}
static void push_cache(void)
{
#ifndef HOST
    if (pushed_at == (uintptr_t)rds) return;
    for (uint32_t a = 0x40000000u; a < 0x40040000u; a += 16u) (void)U8(a);
#endif
    pushed_at = (uintptr_t)rds;
}
static uint32_t next_cluster(uint32_t c) { return ((uint32_t (*)(uint32_t))(uintptr_t)0x40017124u)(c); }
static uint32_t window(struct rd *r, uint32_t clus, uint32_t sec)
{
    unsigned spc = U8(0x46107990u);
    uint32_t c = clus, k, got = 0, cap = rd_cap(r);
    uint8_t *buf = rd_buf(r);
    r->gen = 0;
    if (!spc || c < 2u) return 0;
    push_cache();
    for (k = sec / spc; k && c; --k) c = next_cluster(c);
    uint32_t in = sec % spc;
    while (got < cap && c >= 2u) {
        uint32_t n = spc - in;
        if (n > cap - got) n = cap - got;
        uint32_t lba = U32(0x461079a0u) + (c - 2u) * spc + in;
        ((int (*)(uint32_t, uint32_t, void *, uint32_t))(uintptr_t)U32(U32(0x4694886eu)))(lba, n, buf + got * 512u, 5u);
        got += n; in = 0;
        if (got < cap) c = next_cluster(c);
    }
    r->clus = clus; r->sec0 = sec; r->nsec = got; r->gen = sf_gen;
    return got;
}
static const uint8_t *src_at(struct rd *r, uint32_t clus, uint32_t off, uint32_t first, uint32_t *avail)
{
    uint32_t sec = off >> 9;
    if (r->gen != sf_gen || r->clus != clus || sec < r->sec0 || sec >= r->sec0 + r->nsec) {
        uint32_t s0 = first >> 9;
        if (s0 > sec || sec - s0 >= rd_cap(r)) s0 = sec;
        if (!window(r, clus, s0) || sec >= r->sec0 + r->nsec) { *avail = 0; return 0; }
    }
    off -= r->sec0 << 9;
    *avail = (r->nsec << 9) - off;
    return rd_buf(r) + off;
}
static int32_t decode(const uint8_t *p, unsigned w)
{
    if (w == 2u) {
#ifndef HOST
        if (!((uintptr_t)p & 1u)) { uint32_t v = *(const volatile uint16_t *)p; return (int16_t)(v >> 8 | v << 8); }
#endif
        return (int16_t)(p[0] | p[1] << 8);
    }
    if (w == 3u) return (int16_t)(p[1] | p[2] << 8);
    return ((int)p[0] - 128) * 256;
}
static void put16(uint8_t *o, int32_t v)
{
#ifdef HOST
    o[0] = (uint8_t)v; o[1] = (uint8_t)(v >> 8);
#else
    *(volatile uint16_t *)o = (uint16_t)(((uint32_t)v & 0xffu) << 8 | (((uint32_t)v >> 8) & 0xffu));
#endif
}
static uint32_t decay_gain(const struct zone *z, uint32_t v)
{
    uint32_t g = 65536u, left = z->body - v;
    if (z->frozen && v > z->frozen) v = z->frozen;
    if (v > z->hold) {
        uint32_t d = v - z->hold; unsigned sh = z->decay > 0x100000u ? 10u : z->decay > 0x8000u ? 5u : 0u;
        if (d >= z->decay) return 0;
        g = pow2ms(-(int32_t)((d >> sh) * 119589u / (z->decay >> sh)));
    }
    if (!z->frozen && left < 256u) g = g * left >> 8;
    return g;
}
static void zone_read(struct rd *r, const struct zone *z, uint32_t v, uint32_t n, uint8_t *out, unsigned och)
{
    unsigned sfb = (unsigned)z->ch * z->width;
    while (n) {
        uint32_t run = n, s = z->off + v;
        const uint8_t *p = 0; uint8_t tmp[16]; const int16_t *x = 0;
        int quiet = v >= z->body || !z->clus;
        if (v < z->body && run > z->body - v) run = z->body - v;
        if (!quiet) {
            if (z->looped) {
                if (s >= z->le) s = z->ls + (s - z->le) % (z->le - z->ls);
                if (run > z->le - s) run = z->le - s;
                if (z->xf) {
                    if (s >= z->le - XF) x = xfade[z->xf - 1u] + 2u * (s - (z->le - XF));
                    else if (run > z->le - XF - s) run = z->le - XF - s;
                }
            } else if (s >= z->frames) quiet = 1;
            else if (run > z->frames - s) run = z->frames - s;
        }
        if (!quiet && !x) {
            uint32_t av, at = z->data + s * sfb;
            uint32_t first = z->looped && s >= z->ls && (z->le - z->ls) * sfb <= (rd_cap(r) - 1u) * 512u ? z->data + z->ls * sfb : at;
            p = src_at(r, z->clus, at, first, &av);
            if (!p) quiet = 1;
            else if (av < sfb) {
                for (unsigned k = 0; k < sfb; ++k) { p = src_at(r, z->clus, at + k, at + k, &av); tmp[k] = p ? *p : 0; }
                p = tmp; run = 1;
            } else if (run > av / sfb) run = av / sfb;
        }
        if (z->decay && v < z->body && run > 32u) run = 32u;
        int32_t g = z->gain << 10, dg = 0;
        if (z->decay && v < z->body) {
            g = (int32_t)((decay_gain(z, v) * (z->gain >> 2)) >> 4) ;
            uint32_t v1 = v + run < z->body ? v + run : z->body - 1u;
            dg = ((int32_t)((decay_gain(z, v1) * (z->gain >> 2)) >> 4) - g) / (int32_t)run;
        }
        for (uint32_t i = 0; i < run; ++i) {
            int32_t a = 0, b = 0;
            if (quiet) { }
            else if (x) { a = x[0]; b = x[1]; x += 2; }
            else { a = decode(p, z->width); b = z->ch == 2 ? decode(p + z->width, z->width) : a; p += sfb; }
            if (g != 0x400000) {
                int32_t m = g >> 8; g += dg;
                a = (a * m) >> 14; b = (b * m) >> 14;
                if (a > 32767) a = 32767; else if (a < -32768) a = -32768;
                if (b > 32767) b = 32767; else if (b < -32768) b = -32768;
            }
            put16(out, a); out += 2;
            if (och == 2u) { put16(out, b); out += 2; }
        }
        v += run; n -= run;
    }
}
int sf_read(unsigned slot, uint32_t sector, uint8_t *out, uint32_t nsec, unsigned ctx)
{
    unsigned och = sf_ch[slot], sh = och == 2u ? 2u : 1u;
    uint32_t f = (sector << 9) >> sh, n = (nsec << 9) >> sh;
    unsigned i = 0, count = sf_n[slot];
    const struct zone *z = zones + sf_base[slot];
    while (n) {
        while (i < count && f >= z[i].vstart + z[i].vframes) ++i;
        uint32_t run = n;
        if (i >= count || f < z[i].vstart) {
            if (i < count && run > z[i].vstart - f) run = z[i].vstart - f;
            for (uint32_t k = 0; k < run << sh; ++k) out[k] = 0;
        } else {
            if (run > z[i].vstart + z[i].vframes - f) run = z[i].vstart + z[i].vframes - f;
            zone_read(&rds[ctx], &z[i], f - z[i].vstart, run, out, och);
        }
        out += run << sh; f += run; n -= run;
    }
    return 0;
}
int sf_stream(unsigned slot, uint32_t sector, uint8_t *out, uint32_t nsec) { return sf_read(slot, sector, out, nsec, 0); }
int sf_is(const char *e) { return same(e, "SFZ") || same(e, "ELMULTI"); }
static void sfz_increment(uint32_t *inc, unsigned track)
{
    uint32_t v = 0x800049d8u + 168u * track;
    unsigned s = U8(v + 21u);
    if (s > 128u || !sf_on[s] || U32(v + 4u) != ST_REC(s)) return;
    uint32_t pos = U32(v + 68u);
    const struct zone *z = zones + sf_base[s];
    unsigned n = sf_n[s];
    while (n > 1u && pos >= z[1].vstart) ++z, --n;
    uint32_t f = z->factor, h = *inc >> 16;
    if (f == 65536u) return;
    *inc = h * (f >> 8) >= 0x100000u ? 0x10000000u : h * f + ((*inc & 0xffffu) * (f >> 4) >> 12);
}
struct reg { int lo, hi, key, center, trans, lovel, hivel, off, vol, tune, hold, decay, sustain; uint8_t noloop, bad, over, fixed; uint32_t ls, le; char name[72]; };
struct cand { struct reg r; int root; uint8_t refs, ok; uint32_t clus, data, frames, ls, le, rate, size; uint8_t ch, width, loop, dir, ndir; };
static struct reg glo, grp, reg;
static struct cand cands[NC];
static int8_t kc[KEYS];
static uint8_t kprim[KEYS];
static char dflt[72], line[300], dirpath[400];
static uint32_t tx_clus, tx_at, tx_size, gm0, gm1;
static int gno, prim, best_cover, best_vol, cur_vol, pass, pv_lo, pv_hi, pv_lv, pv_hv;
static int word(int c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-'; }
static int get_line(void)
{
    unsigned n = 0; int any = 0;
    while (tx_at < tx_size) {
        uint32_t av; const uint8_t *p = src_at(&rds[2], tx_clus, tx_at, tx_at, &av);
        if (!p) { tx_at = tx_size; break; }
        any = 1; ++tx_at;
        if (*p == '\n') break;
        if (*p != '\r' && n < sizeof line - 1u) line[n++] = (char)*p;
    }
    line[n] = 0;
    return any;
}
static int32_t milli(const char *s)
{
    static const int8_t N[7] = {9, 11, 0, 2, 4, 5, 7};
    int neg = 0; int32_t v = 0;
    while (*s == ' ' || *s == '\'' || *s == '"') ++s;
    int c = up(*s);
    if (c >= 'A' && c <= 'G') {
        v = N[c - 'A']; ++s;
        if (*s == '#') ++v, ++s; else if (*s == 'b') --v, ++s;
        if (*s == '-') neg = 1, ++s;
        int o = *s >= '0' && *s <= '9' ? *s - '0' : 4;
        return (v + 12 * ((neg ? -o : o) + 1)) * 1000;
    }
    if (*s == '-') neg = 1, ++s; else if (*s == '+') ++s;
    while (*s >= '0' && *s <= '9') { if (v < 200000) v = v * 10 + (*s - '0'); ++s; }
    if (v > 2000000) v = 2000000;
    v *= 1000;
    if (*s == '.') { int m = 100; ++s; while (*s >= '0' && *s <= '9' && m) v += (*s++ - '0') * m, m /= 10; }
    return neg ? -v : v;
}
static uint32_t integer(const char *s) { uint32_t v = 0; while (*s == ' ') ++s; while (*s >= '0' && *s <= '9') v = v * 10u + (uint32_t)(*s++ - '0'); return v; }
static void copy_text(char *d, const char *s, unsigned n) { unsigned i = 0; for (; i + 1u < n && s[i]; ++i) d[i] = s[i] == '\\' ? '/' : s[i]; d[i] = 0; }
static void blank(struct reg *r)
{
    char *p = (char *)r;
    for (unsigned i = 0; i < sizeof *r; ++i) p[i] = 0;
    r->lo = r->hi = r->key = r->center = -1; r->hivel = 127; r->sustain = 100000;
}
static int root_of(const struct reg *r) { return (r->center >= 0 ? r->center : r->key >= 0 ? r->key : 60) - r->trans; }
static void group_end(void)
{
    int n = 0; uint32_t a = gm0, b = gm1;
    for (; a; a &= a - 1u) ++n;
    for (; b; b &= b - 1u) ++n;
    if (pass == 1 && n && (n > best_cover || (n == best_cover && cur_vol > best_vol))) best_cover = n, best_vol = cur_vol, prim = gno;
    gm0 = gm1 = 0; cur_vol = -3000000;
}
static int apart(int a, int b) { return a > b ? a - b : b - a; }
static int vdist(const struct reg *r) { return sf_v < r->lovel ? r->lovel - sf_v : sf_v > r->hivel ? sf_v - r->hivel : 0; }
static uint8_t has_layers;
static void region_end(void)
{
    if (!reg.name[0] || reg.bad) return;
    int lo = reg.lo >= 0 ? reg.lo : reg.key >= 0 ? reg.key : 0, hi = reg.hi >= 0 ? reg.hi : reg.key >= 0 ? reg.key : 127;
    if (pv_lo >= 0 && (lo < pv_lo || (lo <= pv_hi && reg.lovel <= pv_hv && reg.hivel >= pv_lv))) { group_end(); ++gno; }
    pv_lo = lo; pv_hi = hi; pv_lv = reg.lovel; pv_hv = reg.hivel;
    if (reg.lovel > 1 || reg.hivel < 127) has_layers = 1;
    if (lo < KEY0) lo = KEY0;
    if (hi > KEY0 + KEYS - 1) hi = KEY0 + KEYS - 1;
    if (lo > hi) return;
    if (pass == 1) {
        if (vdist(&reg)) return;
        for (int k = lo - KEY0; k <= hi - KEY0; ++k) if (k < 32) gm0 |= 1u << k; else gm1 |= 1u << (k - 32);
        if (reg.vol > cur_vol) cur_vol = reg.vol;
        return;
    }
    int root = root_of(&reg), c = -1;
    for (int k = lo - KEY0; k <= hi - KEY0; ++k) {
        int old = kc[k], win = old < 0, p = gno == prim;
        if (!win) {
            const struct cand *o = &cands[old];
            if (vdist(&reg) != vdist(&o->r)) win = vdist(&reg) < vdist(&o->r);
            else if (p != kprim[k]) win = p;
            else if (reg.vol != o->r.vol) win = reg.vol > o->r.vol;
            else win = apart(KEY0 + k, root) < apart(KEY0 + k, o->root);
        }
        if (!win) continue;
        if (c < 0) {
            for (c = 0; c < NC - 1 && cands[c].refs; ++c) { }
            cands[c].r = reg; cands[c].root = root; cands[c].ok = 0;
        }
        if (old >= 0) --cands[old].refs;
        ++cands[c].refs; kc[k] = (int8_t)c; kprim[k] = (uint8_t)p;
    }
}
static int starts(const char *s, const char *k) { while (*k) if (up(*s++) != up(*k++)) return 0; return 1; }
static void opcode(struct reg *r, const char *k, const char *v)
{
    int32_t m;
    if (same(k, "default_path")) { copy_text(dflt, v, sizeof dflt); return; }
    if (!r) return;
    if (same(k, "sample")) {
        unsigned n = 0;
        while (dflt[n] && n < sizeof r->name - 1u) r->name[n] = dflt[n], ++n;
        copy_text(r->name + n, v, (unsigned)sizeof r->name - n);
    }
    else if (same(k, "loop_mode")) r->noloop = same(v, "no_loop") || same(v, "one_shot");
    else if (same(k, "trigger")) r->bad = !same(v, "attack");
    else if (same(k, "key")) r->key = milli(v) / 1000;
    else if (same(k, "lokey")) r->lo = milli(v) / 1000;
    else if (same(k, "hikey")) r->hi = milli(v) / 1000;
    else if (same(k, "pitch_keycenter")) r->center = milli(v) / 1000;
    else if (same(k, "transpose")) r->trans = milli(v) / 1000;
    else if (same(k, "tune")) r->tune = milli(v);
    else if (same(k, "volume")) r->vol = milli(v);
    else if (same(k, "lovel")) r->lovel = milli(v) / 1000;
    else if (same(k, "hivel")) r->hivel = milli(v) / 1000;
    else if (same(k, "offset")) r->off = (int)integer(v);
    else if (same(k, "ampeg_decay")) m = milli(v), r->decay = m > 400000 ? 400000 : m;
    else if (same(k, "ampeg_hold")) m = milli(v), r->hold = m > 400000 ? 400000 : m;
    else if (same(k, "ampeg_sustain")) r->sustain = milli(v);
    else if (same(k, "pitch_keytrack")) r->fixed = milli(v) == 0;
}
static void sfz_text(void)
{
    struct reg *cur = 0; int in_region = 0;
    tx_at = 0; gno = 0; pv_lo = -1; gm0 = gm1 = 0; cur_vol = -3000000; dflt[0] = 0;
    blank(&glo); blank(&grp);
    while (get_line()) {
        char *s = line;
        for (char *c = line; *c; ++c) if (c[0] == '/' && c[1] == '/') { *c = 0; break; }
        while (*s) {
            while (*s == ' ' || *s == '\t') ++s;
            if (!*s) break;
            if (*s == '<') {
                char *h = ++s;
                while (*s && *s != '>') ++s;
                if (*s) *s++ = 0;
                if (in_region) region_end();
                in_region = same(h, "region");
                if (in_region) { reg = grp; cur = &reg; }
                else if (same(h, "group") || same(h, "master")) { grp = glo; cur = &grp; }
                else if (same(h, "global")) { blank(&glo); grp = glo; cur = &glo; }
                else cur = 0;
                continue;
            }
            char *k = s;
            while (word(*s)) ++s;
            if (*s != '=') { if (*s) ++s; continue; }
            *s++ = 0;
            char *v = s, *e;
            for (; *s && *s != '<'; ++s)
                if (*s == ' ' || *s == '\t') {
                    char *w = s + 1;
                    while (word(*w)) ++w;
                    if (w > s + 1 && *w == '=') break;
                }
            int stop = *s;
            e = s;
            while (e > v && (e[-1] == ' ' || e[-1] == '\t')) --e;
            *e = 0;
            opcode(cur, k, v);
            if (stop == '<') *s = '<'; else if (stop) ++s;
        }
    }
    if (in_region) region_end();
    group_end();
}
static int el_pitch[KEYS], el_n;
static int8_t el_c[KEYS];
static void elmulti_text(void)
{
    int n = -1, vel = -1, take = 0, slot = 0;
    tx_at = 0; el_n = 0;
    while (get_line()) {
        char *s = line;
        while (*s == ' ') ++s;
        if (starts(s, "[[key-zones]]")) {
            if (++n >= KEYS) return;
            blank(&cands[n].r); cands[n].refs = 1; cands[n].ok = 0; cands[n].r.noloop = 1;
            el_c[n] = (int8_t)n; el_pitch[n] = 60; el_n = n + 1; vel = -1; take = 1; slot = 0;
            continue;
        }
        if (n < 0) continue;
        if (starts(s, "[[key-zones.velocity-layers]]")) { slot = 0; continue; }
        if (starts(s, "[[key-zones.velocity-layers.sample-slots]]")) { ++slot; continue; }
        char *k = s;
        while (word(*s)) ++s;
        char *e = s;
        while (*s == ' ') ++s;
        if (*s != '=') continue;
        *e = 0; ++s;
        while (*s == ' ') ++s;
        struct reg *r = &cands[n].r;
        if (same(k, "pitch")) el_pitch[n] = milli(s) / 1000;
        else if (same(k, "velocity")) {
            int v = milli(s), want = sf_v * 1000 / 127;
            if (v > 1000) v /= 127;
            take = vel < 0 || (vel < want && v > vel) || (v >= want && v < vel);
            if (vel >= 0 && v != vel) has_layers = 1;
            if (take) vel = v; }
        else if (take && slot == 1) {
            if (same(k, "sample")) {
                int q = *s == '\'' || *s == '"' ? *s++ : 0; unsigned i = 0;
                while (s[i] && s[i] != q && i < sizeof r->name - 1u) r->name[i] = s[i], ++i;
                r->name[i] = 0; r->noloop = 1; r->over = 0; r->ls = r->le = 0; r->off = 0;
            }
            else if (same(k, "loop-mode")) r->noloop = starts(s, "'Off'") || starts(s, "\"Off\"");
            else if (same(k, "loop-start")) r->ls = integer(s), r->over = 1;
            else if (same(k, "loop-end")) r->le = integer(s) + 1u, r->over = 1;
            else if (same(k, "trim-start")) r->off = (int)integer(s);
        }
    }
}
static void elmulti_keys(void)
{
    for (int i = 1; i < el_n; ++i)
        for (int j = i; j && el_pitch[j] < el_pitch[j - 1]; --j) {
            int p = el_pitch[j]; el_pitch[j] = el_pitch[j - 1]; el_pitch[j - 1] = p;
            int8_t c = el_c[j]; el_c[j] = el_c[j - 1]; el_c[j - 1] = c;
        }
    for (int i = 0; i < el_n; ++i) cands[(int)el_c[i]].refs = 0;
    for (int k = 0; k < KEYS && el_n; ++k) {
        int i = 0;
        while (i + 1 < el_n && KEY0 + k >= (el_pitch[i] + el_pitch[i + 1] + 1) / 2) ++i;
        kc[k] = el_c[i]; cands[(int)el_c[i]].root = el_pitch[i]; ++cands[(int)el_c[i]].refs;
    }
}
static uint8_t drec[336] __attribute__((aligned(4)));
static uint32_t dctx[8];
static void find_files(const char *dir)
{
    for (;;) {
        struct cand *f = 0; unsigned n = 0, d = 0, i;
        for (i = 0; i < NC; ++i) if (cands[i].refs && !cands[i].dir) { f = &cands[i]; break; }
        if (!f) return;
        while (dir[n] && n < 259u) dirpath[n] = dir[n], ++n;
        for (i = 0; f->r.name[i]; ++i) if (f->r.name[i] == '/') d = i + 1u;
        if (d && (!n || dirpath[n - 1u] != '/')) dirpath[n++] = '/';
        for (i = 0; i + 1u < d; ++i) dirpath[n++] = f->r.name[i];
        dirpath[n] = 0;
        for (i = 0; i < NC; ++i) {
            struct cand *c = &cands[i]; unsigned k = 0;
            if (!c->refs || c->dir) continue;
            while (k < d && up(c->r.name[k]) == up(f->r.name[k])) ++k;
            if (k < d) continue;
            while (c->r.name[k] && c->r.name[k] != '/') ++k;
            if (!c->r.name[k]) c->dir = 1, c->ndir = (uint8_t)d;
        }
        if (((int (*)(const char *, void *))(uintptr_t)U32(0x46c8240eu))(dirpath, dctx) >= 0)
            while (!((int (*)(void *, void *))(uintptr_t)U32(0x46c8244eu))(dctx, drec))
                if (!drec[269])
                    for (i = 0; i < NC; ++i) {
                        struct cand *c = &cands[i];
                        if (c->refs && c->dir == 1 && same(c->r.name + c->ndir, (const char *)drec)) c->clus = U32((uintptr_t)drec + 286u), c->ok = 1;
                    }
        for (i = 0; i < NC; ++i) if (cands[i].dir == 1) cands[i].dir = 2;
    }
}
static uint32_t le32(uint32_t clus, uint32_t at)
{
    uint32_t v = 0, av;
    for (unsigned i = 0; i < 4; ++i) { const uint8_t *p = src_at(&rds[2], clus, at + i, at + i, &av); if (p) v |= (uint32_t)*p << (8u * i); }
    return v;
}
static int wav_head(struct cand *c)
{
    uint32_t at = 12, w = c->clus, size = 0, n = 0;
    c->loop = 0; c->data = 0; c->rate = 0;
    if (le32(w, 0) != 0x46464952u || le32(w, 8) != 0x45564157u) return 0;
    uint32_t end = c->size = le32(w, 4) + 8u;
    while (at + 8u <= end && ++n < 40u) {
        uint32_t id = le32(w, at), len = le32(w, at + 4u);
        if (id == 0x20746d66u) {
            uint32_t a = le32(w, at + 8u); unsigned kind = a & 0xffffu;
            c->ch = (uint8_t)(a >> 16); c->rate = le32(w, at + 12u); c->width = (uint8_t)(le32(w, at + 20u) >> 19);
            if ((kind != 1u && kind != 0xfffeu) || c->ch < 1u || c->ch > 2u || c->width < 1u || c->width > 3u || c->rate < 4000u || c->rate > 100000u) return 0;
        } else if (id == 0x61746164u) c->data = at + 8u, size = len;
        else if (id == 0x6c706d73u && len >= 60u && le32(w, at + 36u)) c->ls = le32(w, at + 52u), c->le = le32(w, at + 56u) + 1u, c->loop = 1;
        if (len > end) break;
        at += 8u + len + (len & 1u);
    }
    if (!c->data || !c->rate) return 0;
    c->frames = size / ((uint32_t)c->ch * c->width);
    if (c->r.over) c->ls = c->r.ls, c->le = c->r.le, c->loop = 1;
    if (c->r.noloop) c->loop = 0;
    if (c->le > c->frames) c->le = c->frames;
    if (c->loop && c->ls + 1u >= c->le) c->loop = 0;
    return c->frames != 0u;
}
static void make_xfade(struct zone *z)
{
    static uint8_t used[XFMAX]; unsigned i;
    if (z->ls < XF || z->le - z->ls < 2u * XF) return;
    for (i = 0; i < XFMAX; ++i) used[i] = 0;
    for (i = 0; i < ZMAX; ++i) if (zones[i].slot != 0xffu && zones[i].xf) used[zones[i].xf - 1u] = 1;
    for (i = 0; i < sf_xnew; ++i) used[sf_xlist[i]] = 1;
    for (i = 0; i < XFMAX && used[i]; ++i) { }
    if (i == XFMAX) return;
    for (unsigned j = 0; j < 2u; ++j)
        for (unsigned k = 0; k < XF * 2u; ++k) {
            uint32_t s = (j ? z->ls : z->le) - XF + k / 2u, at = z->data + s * z->ch * z->width + (z->ch == 2 ? (k & 1u) * z->width : 0u), av;
            uint8_t b[4];
            for (unsigned q = 0; q < z->width; ++q) { const uint8_t *p = src_at(&rds[2], z->clus, at + q, at + q, &av); b[q] = p ? *p : 0; }
            int32_t t = (int32_t)(k / 2u) + 1, v = decode(b, z->width);
            xfade[i][k] = (int16_t)(j ? (xfade[i][k] * ((int32_t)XF - t) + v * t) / (int32_t)XF : v);
        }
    z->xf = (uint8_t)(i + 1u); sf_xlist[sf_xnew++] = (uint8_t)i;
}
static uint32_t scale(uint32_t a, uint32_t b) { return (a >> 15) * b + ((a & 0x7fffu) * b >> 15); }
int sf_load(unsigned slot, const char *ext, const char *dir, int fd, uint8_t *info)
{
    static struct zone zn[NC]; static int8_t zc[NC];
    uint32_t h = 0x46c8657eu + 48u * (uint32_t)fd, at = 0;
    unsigned i, nz = 0, stereo = 1; int k, lowk = -1, highk = -1;
    if (slot > 128u) return -2;
    if (!zones_ready) { for (i = 0; i < ZMAX; ++i) zones[i].slot = 0xff; zones_ready = 1; }
    sf_on[slot] = 0; sf_n[slot] = 0; ++sf_gen; sf_xnew = 0;
    for (i = 0; i < 129u; ++i) if (sf_on[i] && U32(ST_REC(i) + 8u) == 1u) sf_on[i] = 0, sf_n[i] = 0;
    for (i = 0; i < ZMAX; ++i) if (zones[i].slot != 0xffu && !sf_on[zones[i].slot]) zones[i].slot = 0xff;
    for (i = 0; i < NC; ++i) cands[i].refs = cands[i].ok = cands[i].dir = 0;
    for (k = 0; k < KEYS; ++k) kc[k] = -1;
    tx_size = U32(h); tx_clus = U32(h + 8u); prim = -1; best_cover = 0; best_vol = -3000000;
    if (tx_size > 0x100000u) return -10;
    sf_v = slot < 128u && sf_vel[slot] ? sf_vel[slot] : 127;
    has_layers = 0;
    if (ext[0] == 'S') { pass = 1; sfz_text(); pass = 2; sfz_text(); }
    else { elmulti_text(); elmulti_keys(); }
    find_files(dir);
    for (i = 0; i < NC; ++i) if (cands[i].refs) cands[i].ok = cands[i].ok && wav_head(&cands[i]);
    sf_layers[slot] = has_layers;
    for (k = 0; k < KEYS; ++k) {
        if (kc[k] >= 0 && !cands[(int)kc[k]].ok) kc[k] = -1;
        if (kc[k] >= 0) { if (lowk < 0) lowk = k; highk = k; if (cands[(int)kc[k]].ch == 2) stereo = 2; }
    }
    if (lowk < 0) return -10;
    sf_bytes[slot] = 0;
    for (i = 0; i < NC; ++i) if (cands[i].refs && cands[i].ok) {
        unsigned j = 0;
        while (j < i && !(cands[j].refs && cands[j].ok && cands[j].clus == cands[i].clus)) ++j;
        if (j == i) sf_bytes[slot] += cands[i].size;
    }
    for (k = 0; k < lowk; ++k) kc[k] = kc[lowk];
    for (k = highk + 1; k < KEYS; ++k) kc[k] = kc[highk];
    for (k = 0; k < KEYS; ++k) {
        int c = kc[k], q, note = KEY0 + k;
        for (q = 0; q < (int)nz; ++q) if (zc[q] == c && (c < 0 || (!cands[c].r.fixed && note - (int)zn[q].root <= 24 && note - (int)zn[q].root >= -36))) break;
        if (q < (int)nz) { zn[q].keys[k >> 5] |= 1u << (k & 31); continue; }
        struct zone *z = &zn[nz];
        char *p = (char *)z;
        for (i = 0; i < sizeof *z; ++i) p[i] = 0;
        z->slot = (uint8_t)slot; z->factor = 65536u; z->gain = 4096; z->ch = 1; z->width = 2;
        int root = note;
        uint32_t lp = 0, len = SILENT;
        if (c >= 0) {
            struct cand *d = &cands[c]; int last = note;
            for (q = k; q < KEYS; ++q) if (kc[q] == c) last = KEY0 + q;
            root = d->root;
            if (last - root > 24 || note - root < -36 || root < 0 || root > 127) {
                root = (note + last) / 2;
                if (last - root > 24) root = note + 24;
            }
            int semis = root - d->root;
            if (d->r.fixed) root = note, semis = d->r.trans;
            z->factor = scale(pow2ms(semis * 1000 + d->r.tune / 100), (d->rate << 15) / 44100u);
            if (z->factor > 0xfffffu) z->factor = 0xfffffu;
            if (!z->factor) z->factor = 1;
            z->gain = (uint16_t)(pow2ms((d->r.vol > 12000 ? 12000 : d->r.vol < -96000 ? -96000 : d->r.vol) * 1993 / 1000) >> 5);
            z->clus = d->clus; z->data = d->data; z->frames = d->frames; z->ch = d->ch; z->width = d->width;
            z->off = (uint32_t)d->r.off < d->frames ? (uint32_t)d->r.off : 0; z->looped = d->loop; z->ls = d->ls; z->le = d->le;
            if (z->looped && z->off >= z->le) z->off = 0;
            uint32_t full = z->frames - z->off;
            if (z->looped) {
                uint32_t turn = z->le - z->ls;
                lp = z->ls >= z->off ? z->ls - z->off : z->le - z->off;
                len = lp + (4095u + turn) / turn * turn; full = 0xffffffffu;
                if (ext[0] == 'E') make_xfade(z);
            }
            int dec = d->r.decay > 0 && d->r.sustain <= 1000;
            if (dec) {
                uint32_t sp = scale(44100u, z->factor >> 1), hm = d->r.hold > 200000 ? 200000u : d->r.hold > 0 ? (uint32_t)d->r.hold : 0u;
                uint32_t cs = sp / 100u, dm = (uint32_t)d->r.decay;
                z->hold = cs * (hm / 10u) + cs * (hm % 10u) / 10u; z->decay = cs * (dm / 10u) + cs * (dm % 10u) / 10u + 1u;
                if (z->decay < 64u) z->decay = 64u;
                uint32_t want = z->hold + z->decay, cap = sp * (at > 0x08000000u ? 4u : 30u);
                if (z->looped && want > cap) {
                    uint32_t turn = z->le - z->ls;
                    if (cap > lp) lp += (cap - lp + turn - 1u) / turn * turn;
                    len = lp + (4095u + turn) / turn * turn; z->frozen = lp; z->body = len + GUARD;
                } else z->body = want < full ? want : full;
            } else z->body = z->looped ? len + GUARD : full;
            if (!z->frozen && (dec || !z->looped)) lp = z->body, len = lp + SILENT;
        }
        z->root = (uint8_t)root;
        z->vstart = ((at + 255u) & ~255u) + 128u + (uint32_t)root;
        z->vframes = len + GUARD; at = z->vstart + z->vframes;
        z->loop = lp; z->len = len; z->keys[k >> 5] |= 1u << (k & 31); zc[nz++] = (int8_t)c;
        if (at > 0x10000000u) return -10;
    }
    for (i = 0; i + nz <= ZMAX; ++i) {
        unsigned j = 0;
        while (j < nz && zones[i + j].slot == 0xffu) ++j;
        if (j == nz) break;
        i += j;
    }
    if (i + nz > ZMAX) return -16;
    for (unsigned j = 0; j < nz; ++j) zones[i + j] = zn[j];
    sf_base[slot] = (uint16_t)i; sf_n[slot] = (uint8_t)nz; sf_ch[slot] = (uint8_t)stereo; sf_total[slot] = at + 256u;
    info[4] = 2; info[5] = (uint8_t)stereo; info[6] = 16; info[7] = (uint8_t)(2u * stereo);
    U32((uintptr_t)info + 10u) = sf_total[slot]; U32((uintptr_t)info + 14u) = 0;
    sf_on[slot] = 1;
    return 0;
}
void sf_slices(unsigned slot)
{
    uint32_t a = ST_SET(slot);
    for (unsigned i = 0; i < sf_n[slot]; ++i) {
        const struct zone *z = zones + sf_base[slot] + i;
        for (unsigned k = 0; k < KEYS; ++k)
            if (z->keys[k >> 5] >> (k & 31u) & 1u) {
                U32(a + 312u + 12u * k) = z->vstart; U32(a + 316u + 12u * k) = z->vstart + z->len; U32(a + 320u + 12u * k) = z->vstart + z->loop;
            }
        if (slot == 128u && (z->keys[0] >> (60 - KEY0) & 1u)) {
            U32(a + 300u) = z->vstart; U32(a + 304u) = z->vstart + z->len; U32(a + 308u) = z->vstart + z->loop;
        }
    }
    if (slot != 128u) U32(a + 300u) = 0, U32(a + 304u) = sf_total[slot], U32(a + 308u) = 0;
    U32(a + 1092u) = slot == 128u ? 0u : KEYS;
    U32(a + 272u) = 0; U32(a + 292u) = 1u; U32(a + 260u) = sf_bytes[slot];
}
int sf_info(const char *path, uint8_t *info)
{
    const char *e = path;
    for (const char *p = path; *p; ++p) if (*p == '.') e = p + 1;
    if (!sf_is(e)) return ((int (*)(const char *, uint8_t *))(uintptr_t)0x4002162cu)(path, info);
    for (unsigned i = 0; i < 18u; ++i) info[i] = 0;
    info[4] = 1; info[5] = 2; info[6] = 16; info[8] = 0xac; info[9] = 0x44;
    return 1;
}
#ifndef HOST
static void sf_ask(unsigned slot)
{
    static uint8_t msg[22] __attribute__((section(".data"), aligned(2))) = {0};
    for (unsigned i = 0; i < sizeof msg; ++i) msg[i] = 0;
    msg[0] = 1; msg[5] = (uint8_t)slot;
    ((void (*)(uint32_t, void *))(uintptr_t)0x40000c3cu)(0x460d17ceu, msg);
}
#define NB_VEL 66u
static void sf_tick(void)
{
    static uint8_t at __attribute__((section(".data"))) = 0, rest __attribute__((section(".data"))) = 0;
    static uint8_t still __attribute__((section(".data"))) = 0;
    static uint16_t last __attribute__((section(".data"))) = 0;
    if (rest) { --rest; return; }
    unsigned s = at = (uint8_t)((at + 1u) % 128u);
    if (U32(ST_REC(s) + 8u) == 3u && U32(ST_REC(s) + 12u) == (uint32_t)-30 && !sf_on[s]) {
        const char *path = (const char *)(uintptr_t)ST_SET(s), *e = path;
        for (const char *p = path; p < path + 256 && *p; ++p) if (*p == '.') e = p + 1;
        if (e != path && sf_is(e)) { sf_ask(s); rest = 60u; return; }
    }
    if (!bank_ok()) return;
    const volatile uint8_t *p = part_at(U8(0x100b14cfu) & 3u);
    uint8_t seen[8]; unsigned n = 0;
    for (unsigned t = 0; t < 8u; ++t) {
        if (!ours(p, t)) continue;
        unsigned slot = p[0x2cau + 5u * t], i = 0;
        while (i < n && seen[i] != slot) ++i;
        if (i < n) continue;
        seen[n++] = (uint8_t)slot;
        if (slot >= 128u || !sf_on[slot] || !sf_layers[slot]) continue;
        unsigned v = p[NB_VEL + 30u * t];
        if (!v || v > 127u) v = 127u;
        if (v == (sf_vel[slot] ? sf_vel[slot] : 127u)) continue;
        uint16_t key = (uint16_t)(slot << 8 | v);
        if (key != last) { last = key; still = 0; return; }
        if (++still < 25u) return;
        still = 0; last = 0; sf_vel[slot] = (uint8_t)v;
        sf_ask(slot); rest = 40u;
        return;
    }
}
#endif
#ifndef HOST
#define RING_SILENCE U32(0x40093434u)
uint8_t sf_waiting;
static uint8_t wait_inside;
static int32_t wait_at[8], wait_left[8];
static uint64_t ring_at(uint32_t voice, int32_t pos)
{
    wait_inside = 1;
    uint64_t r = ((uint64_t (*)(uint32_t, int32_t))(uintptr_t)0x400932e8u)(voice, pos);
    wait_inside = 0;
    return r;
}
uint64_t sf_wait(uint32_t voice, int32_t pos, uint32_t ptr, uint32_t len)
{
    uint64_t as_is = (uint64_t)ptr << 32 | len, r = as_is;
    unsigned t = (voice - 0x800049d8u) / 168u;
    if (wait_inside || t > 7u || voice != 0x800049d8u + 168u * t) return as_is;
    uint8_t bit = (uint8_t)(1u << t);
    uint32_t silence = RING_SILENCE;
    int32_t start = (int32_t)U32(voice + 48u), end = (int32_t)U32(voice + 52u);
    if (sf_waiting & bit) {
        int32_t gone = pos - wait_at[t];
        if (gone < 0 || gone >= 2048 || wait_at[t] - start < 0 || wait_at[t] - start >= 64 || (wait_left[t] -= gone) < 0) sf_waiting &= (uint8_t)~bit;
        else {
            for (unsigned o = 64; o <= 76u; o += 4u) U32(voice + o) -= (uint32_t)gone;
            pos = wait_at[t]; r = ring_at(voice, pos);
        }
    }
    if (!(sf_waiting & bit)) {
        if (!U8(voice + 28u) || pos - start < 0 || pos - start >= 64 || U8(voice + 36u) & 0x80u) return as_is;
        unsigned slot = (U32(voice + 4u) - 0x46c90a78u) / 44u;
        if (!(slot < 129u && sf_on[slot]) && !(bank_ok() && ours(part_at(U8(0x100b14cfu) & 3u), t))) return as_is;
    }
    int32_t n = (int32_t)(uint32_t)r;
    if ((uint32_t)(r >> 32) != silence && n > 0 && (pos + n >= end || (uint32_t)(ring_at(voice, pos + n) >> 32) != silence)) {
        sf_waiting &= (uint8_t)~bit;
        return r;
    }
    if (!(sf_waiting & bit)) sf_waiting |= bit, wait_at[t] = pos, wait_left[t] = 8192;
    return (uint64_t)silence << 32 | 1024u;
}
unsigned sf_give_way(unsigned self, int prio)
{
    if (prio > 20) return 0;
    uint32_t silence = RING_SILENCE;
    unsigned hungry = 0;
    for (unsigned t = 0; t < 8u && !hungry; ++t) {
        uint32_t v = 0x800049d8u + 168u * t, sr;
        if (t == self) continue;
        __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) : : "cc", "memory");
        unsigned slot = (U32(v + 4u) - 0x46c90a78u) / 44u;
        if (U8(v) && !U8(v + 20u) && !(U8(v + 36u) & 0x80u) && slot < 129u && sf_on[slot] && !U32(U32(v + 4u) + 8u)) {
            int32_t pos = (int32_t)U32(v + 68u), end = (int32_t)U32(v + 52u);
            if (pos < end) {
                uint64_t r = ring_at(v, pos);
                int32_t n = (int32_t)(uint32_t)r;
                hungry = (uint32_t)(r >> 32) == silence || (n > 0 && pos + n < end && (uint32_t)(ring_at(v, pos + n) >> 32) == silence);
            }
        }
        __asm__ volatile("move.w %0,%%sr" : : "d"(sr) : "cc", "memory");
    }
    return hungry;
}
#endif
#ifndef HOST
__asm__(
".text\n\t.even\n"
".globl sf_ext_entry, sf_parse_entry, sf_size_entry, sf_slices_entry, sf_first_entry, sf_stream_entry, sf_trig_entry, sf_wave_entry, sf_list_entry, sf_pick_entry, sf_fresh_entry, sf_info_entry, sf_fetch_exit, sf_ring_entry, sf_prev_loop, sf_weight_entry\n"
"sf_ext_entry:\n\tmove.l (%a2),%d0\n\tcmpi.l #0x53465a00,%d0\n\tjbeq 1f\n\tcmpi.l #0x454c4d55,%d0\n\tjbeq 1f\n"
"\tmoveq #3,%d2\n\tmove.l %d2,8(%a3)\n\tmoveq #-30,%d3\n\tjmp 0x40093aca\n1:\tjmp 0x40093ad4\n"
"sf_parse_entry:\n\tmove.l (%a2),%d0\n\tcmpi.l #0x53465a00,%d0\n\tjbeq 1f\n\tcmpi.l #0x454c4d55,%d0\n\tjbeq 1f\n"
"\tlea sf_on,%a0\n\tclr.b (0,%a0,%d7.l)\n\tjsr 0x400210fc\n\tjmp 0x40093b18\n"
"1:\tpea -342(%fp)\n\tmove.l %a2,-(%sp)\n\tmove.l %d7,-(%sp)\n\tjsr sf_load\n\tlea 12(%sp),%sp\n\tjmp 0x40093b18\n"
"sf_fresh_entry:\n\tjsr 0x40099148\n\tmove.l 4(%sp),%d0\n\tcmpi.l #128,%d0\n\tjbhi 1f\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d0.l)\n\tjbeq 1f\n\tmove.l %d0,-(%sp)\n\tjsr sf_slices\n\taddq.l #4,%sp\n1:\tjmp 0x40084c3a\n"
"sf_size_entry:\n\taddq.l #4,%sp\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d7.l)\n\tjbne 1f\n\tcmp.l %d2,%d0\n\tjbcc 1f\n\tjmp 0x40093c10\n1:\tjmp 0x40093c2c\n"
"sf_slices_entry:\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d7.l)\n\tjbeq 1f\n\tmove.l %d7,-(%sp)\n\tjsr sf_slices\n\taddq.l #4,%sp\n"
"1:\tmove.l %d7,-(%sp)\n\tclr.l -(%sp)\n\tjsr 0x40099680\n\tjmp 0x40093cf8\n"
"sf_first_entry:\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d7.l)\n\tjbne 1f\n\tmovea.l 0x46c82426,%a0\n\tjsr (%a0)\n\tjmp 0x40093d96\n"
"1:\tmove.l 8(%sp),%d0\n\tmovea.l 4(%sp),%a0\n\tpea 2\n\tmove.l %d0,-(%sp)\n\tmove.l %a0,-(%sp)\n\tclr.l -(%sp)\n\tmove.l %d7,-(%sp)\n\tjsr sf_read\n\tlea 20(%sp),%sp\n\tjmp 0x40093d96\n"
"sf_stream_entry:\n\tmove.l 4(%sp),%d0\n\tcmpi.l #128,%d0\n\tjbhi 1f\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d0.l)\n\tjbeq 1f\n\tjmp sf_stream\n"
"1:\tlea -28(%sp),%sp\n\tmovem.l %d2-%d7/%a2,(%sp)\n\tjmp 0x40017e80\n"
"sf_trig_entry:\n\tmove.l 84(%sp),%d0\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d0.l)\n\tjbne 1f\n\tjsr 0x40018e40\n\tjmp 0x40094636\n"
"1:\tmove.l 8(%sp),%d1\n\tmovea.l 4(%sp),%a0\n\tpea 1\n\tmove.l %d1,-(%sp)\n\tmove.l %a0,-(%sp)\n\tmove.l %d6,%d1\n\tlsl.l #3,%d1\n\tmove.l %d1,-(%sp)\n\tmove.l %d0,-(%sp)\n\tjsr sf_read\n\tlea 20(%sp),%sp\n\tjmp 0x40094636\n"
"sf_wave_entry:\n\tmove.l 92(%sp),%d0\n\tcmpi.l #128,%d0\n\tjbhi 2f\n\tlea sf_on,%a0\n\ttst.b (0,%a0,%d0.l)\n\tjbne 1f\n2:\tmovea.l 0x46c82426,%a0\n\tjsr (%a0)\n\tjmp 0x400931be\n"
"1:\tmove.l 80(%sp),%d1\n\tmuls.l %d3,%d1\n\tlsr.l #8,%d1\n\tlsr.l #1,%d1\n\tpea 3\n\tmove.l 12(%sp),-(%sp)\n\tmove.l 12(%sp),-(%sp)\n\tmove.l %d1,-(%sp)\n\tmove.l %d0,-(%sp)\n\tjsr sf_read\n\tlea 20(%sp),%sp\n\tjmp 0x400931be\n"
"sf_fetch_exit:\n\tmovem.l (%sp),%d2-%d7/%a2\n\tlea 28(%sp),%sp\n\ttst.b sf_waiting\n\tjbne 1f\n\tmovea.l 4(%sp),%a1\n\ttst.b 28(%a1)\n\tjbne 1f\n\trts\n"
"1:\tmove.l %d1,-(%sp)\n\tmove.l %d0,-(%sp)\n\tmove.l 16(%sp),-(%sp)\n\tmove.l 16(%sp),-(%sp)\n\tjsr sf_wait\n\tlea 16(%sp),%sp\n\trts\n"
"sf_prev_loop:\n\tmovea.l -72(%fp),%a0\n\tmove.b 24(%a0),%d1\n\tmove.b 21(%a2),%d0\n\tcmpi.b #-128,%d0\n\tjbne 1f\n\ttst.b sf_on+128\n\tjbeq 1f\n\tmoveq #1,%d1\n1:\tjmp 0x40007b22\n"
"sf_weight_entry:\n\tmove.l 36(%a2),-(%sp)\n\tcmpi.l #128,%d3\n\tjbhi 1f\n\tlea sf_on,%a1\n\ttst.b (0,%a1,%d3.l)\n\tjbeq 1f\n\tlea sf_bytes,%a1\n\tmove.l (0,%a1,%d3.l*4),%d0\n\tjbra 2f\n1:\tjsr (%a0)\n2:\tjmp 0x400787e8\n"
"sf_ring_entry:\n\tmove.l %fp,-(%sp)\n\tmove.l %a4,-(%sp)\n\tjsr sf_give_way\n\taddq.l #8,%sp\n\ttst.l %d0\n\tjbeq 1f\n\tjmp 0x40092018\n"
"1:\tmoveq #0,%d0\n\tmove.b 6(%a3),%d0\n\taddq.l #1,%d0\n\tmoveq #11,%d1\n\tjmp 0x40091f76\n"
"sf_info_entry:\n\tjsr sf_info\n\tjmp 0x400848fa\n"
"sf_list_entry:\n\tmove.l 12(%sp),%d0\n\tcmpi.l #0x400b655e,%d0\n\tjbne 1f\n\tmove.l #sf_types,%d0\n\tmove.l %d0,12(%sp)\n"
"1:\tlea -2872(%sp),%sp\n\tmovem.l %d2-%d7/%a2-%a6,(%sp)\n\tjmp 0x4007f23c\n"
"sf_pick_entry:\n\taddq.l #8,%sp\n\ttst.l %d0\n\tjbeq 1f\n\tmove.l %d2,-(%sp)\n\tjsr sf_is\n\taddq.l #4,%sp\n\ttst.l %d0\n\tjbeq 2f\n\ttst.l 0x46c8d1a0\n\tjbeq 1f\n2:\tjmp 0x4006c530\n1:\tpea 0x104\n\tjmp 0x4006c4c8\n"
);
#endif
