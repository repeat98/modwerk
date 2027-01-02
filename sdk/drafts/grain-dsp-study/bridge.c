/* SPDX-License-Identifier: MIT
 * Offline transport and control study for Grain by A Force Truly Evil.
 * The published scheduler and reference renderer are both used verbatim. */
#include "gran.c"

#define FRAMES 16
#define CAPACITY 16384
#define CHUNK 14
#define MIN_FRAMES 64

typedef struct {
    unsigned base, length;
    int resident;
} Cache;

/* For a longer Flex sample, centre the initial cache around POS.
 * Choose the route before playback. Do not copy during the audio callback. */
static Cache select_region(const GranSample *s, unsigned capacity, unsigned pos)
{
    unsigned n = s->count < capacity ? s->count : capacity;
    unsigned center = gran_position(s->count, pos);
    unsigned base = center < n/2 ? 0 : center - n/2;
    if (base > s->count - n) base = s->count - n;
    return (Cache){base, n, n >= MIN_FRAMES && n <= CAPACITY};
}

static inline uint32_t lane(unsigned word) { return (uint32_t)word << 16; }

/* Copy outside playback, from the same 16 high bits used by gran_render.
 * A failed load invalidates the entire cache. Never play a partial upload. */
static int upload(const GranSample *s, GranPage *pg, Cache cache, unsigned offset, volatile uint32_t *p)
{
    unsigned first = cache.base + offset;
    unsigned n = cache.length - offset;
    if (n > CHUNK) n = CHUNK;
    p[0] = p[2] = 0;
    p[1] = lane(0x4000 | n);
    p[3] = lane(offset);
    unsigned stride = s->bytes*s->channels;
    for (unsigned j = 0; j < n; ) {
        if (!gran_page(pg, s, first+j)) return 0;
        unsigned index = first+j-pg->pfirst;
        unsigned run = pg->pcount - index;
        if (run > n-j) run = n-j;
        const uint8_t *q = (const uint8_t *)pg->page + index*stride;
        unsigned right = s->channels == 2 ? s->bytes : 0;
        for (; run; --run, ++j, q += stride) {
            int32_t l = GRAN_RD16(q), r = GRAN_RD16(q+right);
            p[4+j*2] = lane(l+32768);
            p[5+j*2] = lane(r+32768);
        }
    }
    for (unsigned i = 4+2*n; i < 32; ++i) p[i] = 0;
    return 1;
}

/* A partial cache needs enough state for a seamless return to the
 * ColdFire on a miss. Stay strictly inside it, so no wrap or bounce
 * has to be replayed. Include the position after the last sample. */
static int fits(const GranTrack *t, Cache cache, int32_t whole, uint32_t frac)
{
    unsigned step = (unsigned)whole + (frac != 0);
    for (unsigned k = 0; k < GRAN_MAX; ++k) {
        const GranGrain *g = t->g + k;
        if (!g->left) continue;
        unsigned i = g->idx - cache.base;
        unsigned span = step * (FRAMES - g->start);
        if (i >= cache.length || (g->rev ? i < span : i + span >= cache.length))
            return 0;
    }
    return 1;
}

/* Advance once for a whole run using two 16-bit products. */
static void shadow(GranGrain *g, unsigned m, int32_t whole, uint32_t frac)
{
    uint32_t lo = m * (frac & 65535);
    uint32_t hi = m * (frac >> 16) + (lo >> 16);
    uint32_t w = m * (uint32_t)whole + (hi >> 16);
    uint32_t f = (hi << 16) | (lo & 65535);
    if (g->rev) {
        w = 0u - w - (f != 0);
        f = 0u - f;
    }
    advance_cursor(&g->idx, &g->fr, w, f);
    g->ph += m * g->phs;
}

/* The minimum free spacing is 441*64/256 = 110 frames. A normal
 * Octatrack tempo also permits at most one birth per 16-frame packet.
 * On the control copy, ph marks an announced voice. DSP owns the cursor. */
static int packet(GranEngine *e, unsigned track, const GranParams *p, const GranSample *s,
                  int32_t whole, uint32_t frac, Cache *cache, uint32_t *dst)
{
    GranTrack *t = &e->t[track];
    volatile uint32_t *out = dst;
    if (!cache->resident) {
        gran_render(e, track, p, s, whole, frac, (int32_t *)dst, FRAMES);
        return 0;
    }
    gran_spawn(e, t, p, s, FRAMES, whole, frac);
    int partial = cache->length != s->count;
    if (partial && !fits(t, *cache, whole, frac)) {
        /* Birth, random draws and SCAN already ran. Disable the second
         * spawn pass only for this block, then continue on the CPU. */
        uint8_t on = t->on;
        t->on = 0;
        gran_render(e, track, p, s, whole, frac, (int32_t *)dst, FRAMES);
        t->on = on;
        cache->resident = 0;
        return 0;
    }
    out[0] = out[2] = 0;
    out[1] = lane(0x8000 | (t->edge << 8) | p->shape);
    out[3] = lane(cache->length);
    out[4] = lane((whole << 8) | (frac >> 24));
    out[5] = lane((frac >> 8) & 65535);
    out[6] = lane(frac & 255);
    #pragma GCC unroll 19
    for (unsigned j = 13; j < 32; ++j) out[j] = 0;
    for (unsigned k = 0; k < GRAN_MAX; ++k) {
        GranGrain *g = t->g + k;
        unsigned m = FRAMES - g->start;
        if (m > g->left) m = g->left;
        out[7+k] = lane(m);
        if (!m) continue;
        if (!g->ph) {
            out[13] = lane(k+1);
            out[14] = lane(g->idx - cache->base);
            out[15] = lane(32768 - g->pan/2);
            out[16] = lane(g->phs >> 16);
            out[17] = lane(g->phs);
            out[18] = lane(g->start*2);
            out[19] = lane(g->rev);
            if (!partial) g->ph = 1;
            g->start = 0;
        }
        if (partial) shadow(g, m, whole, frac);
        g->left -= m;
    }
    return 1;
}

#ifndef GRAIN_CF
#include <string.h>

void windows(uint16_t *out)
{
    for (unsigned i = 0; i < 4; ++i) memcpy(out + i*256, gran_shapes[i], 512);
}

/* Tests may use arbitrarily short pages and deliberate gaps. */
typedef struct { const uint8_t *pcm; unsigned frames, stride, page, missing; } Pages;

static uintptr_t locate(const void *ctx, uint32_t i, uint32_t *first, uint32_t *n)
{
    const Pages *p = ctx;
    *first = (i / p->page)*p->page;
    *n = p->frames - *first;
    if (*n > p->page) *n = p->page;
    if (i / p->page == p->missing) return 0;
    return (uintptr_t)(p->pcm + *first*p->stride);
}

/* Both engines start independently. Report the first raw PCM block
 * separately so the harness can check the handoff sample for sample. */
int stream(const uint8_t *pcm, unsigned length, unsigned channels, unsigned bytes,
           unsigned page, unsigned missing, const int32_t *row, unsigned n, unsigned capacity,
           int32_t *reference, uint32_t *controls, uint32_t *load, unsigned *active)
{
    Pages pages = {pcm, length, channels*bytes, page, missing};
    GranSample s = {length, bytes, channels, locate, &pages};
    GranPage pg = {0};
    GranEngine a, b;
    gran_init(&a);
    gran_init(&b);
    Cache cache = select_region(&s, capacity, row[0]);
    unsigned packets = 0;
    *active = 0;
    if (cache.resident) {
        for (unsigned i = 0; i < cache.length; i += CHUNK) {
            if (!upload(&s, &pg, cache, i, load + packets*32)) {
                cache.resident = 0;
                packets = 0;
                break;
            }
            ++packets;
        }
    }
    for (unsigned i = 0; i < n; ++i, row += 14) {
        GranParams p = {.pos = row[0] >> 8, .posf = row[0], .size = row[1],
                        .dens = row[2], .spray = row[3], .shape = row[4], .dir = row[5],
                        .pan = row[6], .sync = row[7], .scan = row[8]};
        for (unsigned path = 0; path < 2; ++path) {
            GranEngine *e = path ? &b : &a;
            gran_set_edge(e, 0, row[9]);
            if (row[10]) gran_trigger(e, 0);
            gran_params(e, 0, &p, &s, row[11]);
            if (path)
                *active += packet(e, 0, &p, &s, row[12], (uint32_t)row[13], &cache, controls+i*32);
            else
                gran_render(e, 0, &p, &s, row[12], (uint32_t)row[13], reference+i*32, FRAMES);
        }
    }
    return packets;
}
#endif
