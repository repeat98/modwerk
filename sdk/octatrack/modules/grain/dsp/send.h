/* SPDX-License-Identifier: MIT
 * Grain's grains to the DSP: the ColdFire's end (engine.asm is the other, and has the record's layout). The ColdFire
 * keeps every birth, cursor, edge and page of gran.c and reads the frames; the DSP does the windows, pans and sums.
 * Four stereo grains, or six mono, fill a record. Past that three go and the rest are mixed here as before, sent as
 * their sums. Included by gran.c when GRAN_SEND is defined: in the package, not in grain_core.s. */
#if defined(__m68k__)
typedef uint32_t __attribute__((may_alias)) Long;
#define PUT16(p, v) (*(p) = (uint16_t)(v))
#define PUT32(p, v) (*(Long *)(p) = (uint32_t)(v))
#define GET16(p) ((uint32_t)*(p))
/* One frame's high words to `to`, then the Q32.32 cursor's step, as mix_page has both. */
#define SEND_STEP "\n\tadd.l %4,%2\n\taddx.l %5,%1"
#define SEND(read, scratch) __asm__(read SEND_STEP : "+a"(to), "+d"(at), "+d"(fr), "=&a"(scratch) : "d"(frac), "d"(whole), "a"(page) : "cc", "memory")
#define SEND_STEREO16 SEND("move.l (%6,%1.l*4),(%0)+", q)
#define SEND_STEREO24 SEND("lea (%6,%1.l*2),%3\n\tmove.w (%3,%1.l*4),(%0)+\n\tmove.w (3,%3,%1.l*4),(%0)+", q)
#define SEND_MONO16 SEND("move.w (%6,%1.l*2),(%0)+", q)
#define SEND_MONO24 SEND("lea (%6,%1.l*2),%3\n\tmove.w (%3,%1.l),(%0)+", q)
#else   /* the instrument's bytes, for the tests */
#define PUT16(p, v) (((uint8_t *)(p))[0] = (uint8_t)((v) >> 8), ((uint8_t *)(p))[1] = (uint8_t)(v))
#define PUT32(p, v) (PUT16(p, (uint32_t)(v) >> 16), PUT16((p) + 1, v))
#define GET16(p) ((uint32_t)((const uint8_t *)(p))[0] << 8 | ((const uint8_t *)(p))[1])
#define SEND(size, second) (q = page + (size) * at, PUT16(to, GRAN_RD16(q)), ++to, \
    (second) ? (PUT16(to, GRAN_RD16(q + (second))), ++to) : to, advance_cursor(&at, &fr, (uint32_t)whole, frac))
#define SEND_STEREO16 SEND(4u, 2)
#define SEND_STEREO24 SEND(6u, 3)
#define SEND_MONO16 SEND(2u, 0)
#define SEND_MONO24 SEND(3u, 0)
#endif
#define SEND_RUN(one) do { for (; run >= 4u; run -= 4u) { one; one; one; one; } for (; run; --run) one; } while (0)

enum { SEND_FRAMES = 24 };
#define SEND_BIAS 0x20000           /* five grains at 3 dB below full scale stay inside 18 bits */

/* The words behind the packet's header before any data: control, five a run, and to a pair. */
static inline unsigned send_heads(unsigned runs) { return (5u * runs + 2u) & ~1u; }
static inline unsigned send_residual(unsigned n) { return 2u * n + 2u * ((n + 7u) / 8u); }
static inline unsigned send_words(unsigned frames, unsigned stereo) { return stereo ? 2u * frames : (frames + 1u) & ~1u; }

/* Whether one stereo grain and the sums of the others fit `room` words: then any set of grains does. */
static inline int gran_sendable(unsigned n, unsigned room)
{
    return n - 1u < SEND_FRAMES && send_heads(1) + send_residual(n) + 2u * n <= room;
}

/* A grain's next n frames; one outside the sample or on no page is silent, as mix_grain has it. */
static __attribute__((noinline)) void send_grain(GranGrain *g, GranPage *pg, const GranSample *s, int32_t whole,
                                                 uint32_t frac, Half *to, unsigned n)
{
    const uint32_t step = whole < 0 ? 0u - (uint32_t)whole : (uint32_t)whole + (frac != 0);
    uint32_t idx = g->idx, fr = g->fr;
    g->ph += n * g->phs;
    while (n) {
        if (idx >= s->count || !gran_page(pg, s, idx)) {
            PUT16(to, 0); ++to;
            if (s->channels > 1) { PUT16(to, 0); ++to; }
            advance_cursor(&idx, &fr, (uint32_t)whole, frac);
            --n;
            continue;
        }
        const uint8_t *page = (const uint8_t *)pg->page, *q;
        uint32_t first = pg->pfirst, at = idx - first, size = s->count - first, run = n;
        if (pg->pcount < size) size = pg->pcount;
        uint32_t room = whole < 0 ? at : size - 1u - at;
        if ((run - 1u) * step > room) run = room / step + 1u;   /* sure to stay on the page; the rest goes round again */
        n -= run;
        if (s->channels > 1) {
            if (s->bytes == 3) SEND_RUN(SEND_STEREO24);
            else SEND_RUN(SEND_STEREO16);
        } else if (s->bytes == 3) SEND_RUN(SEND_MONO24);
        else SEND_RUN(SEND_MONO16);
        idx = first + at;
    }
    g->idx = idx; g->fr = fr;
}

/* gran_render, but for the mix: `room` words at `to`, the packet's PCM and what is behind it in the record. mix: what
 * this side mixed, + SEND_BIAS, if the control word says so. 0 when no grain sounds: the packet is silent and complete. */
static int gran_send(GranEngine *e, unsigned track, const GranParams *p, const GranSample *s, int32_t whole, uint32_t frac,
                     Half *to, unsigned room, unsigned n, StereoSum *mix)
{
    GranTrack *t = &e->t[track];
    const unsigned stereo = s->channels > 1, shape = p->shape > 3 ? 0 : p->shape;
    const uint32_t step = whole < 0 ? 0u - (uint32_t)whole : (uint32_t)whole + (frac != 0);
    const uint16_t *win = gran_shapes[shape];
    unsigned live = 0, words = 0, runs, residual = 0, walk = 0;
    uint32_t left[GRAN_MAX];        /* a grain done before the walk hides from it; 0: it has not hidden */
    uint8_t size[GRAN_MAX];

    if (s->count)
        gran_spawn(e, t, p, s, n, whole, frac);
    for (unsigned k = 0; k < GRAN_MAX; ++k) {
        const GranGrain *g = &t->g[k];
        size[k] = 0; left[k] = 0;
        if (!g->left || g->start >= n) continue;
        unsigned m = n - g->start;
        if (m > g->left) m = g->left;
        size[k] = m;
        live++; words += send_words(m, stereo);
    }
    if (!live) {
        for (unsigned i = 0; i < n; ++i) { PUT32(to + 4u * i, 0); PUT32(to + 4u * i + 2u, 0); }
        return 0;
    }
    runs = live;
    if (send_heads(live) + words > room) {
        residual = walk = send_residual(n);
        runs = words = 0;
        for (unsigned k = 0; k < GRAN_MAX; ++k) {
            unsigned w = send_words(size[k], stereo);
            if (!w) continue;
            if (send_heads(runs + 1u) + residual + words + w > room) size[k] = 0;   /* mixed here */
            else runs++, words += w;
        }
        for (unsigned i = 0; i < n; ++i) mix[i].mid = mix[i].side = SEND_BIAS;
    }
    Half *sums = to + send_heads(runs), *data = sums + residual, *head = to + 1;
    PUT16(to, runs | (residual ? 8u : 0u) | n << 4);
    for (unsigned k = 0; k < GRAN_MAX; ++k) {
        GranGrain *g = &t->g[k];
        unsigned m = size[k], start = g->start;
        if (!m) continue;
        PUT16(head, m | start << 5 | shape << 10 | (stereo ? 0u : 1u << 12));
        PUT16(head + 1, g->pan / 2);
        PUT16(head + 2, g->ph >> 8);
        PUT16(head + 3, g->ph << 8 | (g->phs >> 16 & 255u));
        PUT16(head + 4, g->phs);
        head += 5;
        /* Far from both edges the cursor only runs on. Else mix_voices walks the grain and hands its frames to `data`. */
        int back = whole < 0 ? !g->rev : g->rev != 0;
        if (g->idx < s->count && (back ? g->idx : s->count - 1u - g->idx) > m * (step + 1u)) {
            send_grain(g, &t->pg, s, g->rev ? -whole - (frac != 0) : whole, g->rev ? 0u - frac : frac, data, m);
            g->start = 0;
            left[k] = g->left; g->left = 0;
        } else {
            send_to[k] = data - (stereo ? 2u : 1u) * start;
            walk = 1;
        }
        data += send_words(m, stereo);
    }
    if (walk) {
        if (stereo) mix_voices(t, s, whole, frac, win, mix, n, s->count, 1, 1);
        else mix_other(t, s, whole, frac, win, mix, n, s->count, 0);
    }
    for (unsigned k = 0; k < GRAN_MAX; ++k) {
        send_to[k] = 0;
        if (left[k]) t->g[k].left = left[k] - size[k];
    }
    if (residual) {
        Half *low = sums + 2u * n;
        for (unsigned i = 0; i < n; low += 2) {
            uint32_t bits = 0;
            for (unsigned end = i + 8u; i < end; ++i) {
                bits <<= 4;
                if (i >= n) continue;
                uint32_t mid = (uint32_t)mix[i].mid, side = (uint32_t)mix[i].side;
                PUT32(sums, mid << 14 | side >> 4);
                sums += 2;
                bits |= side & 15u;
            }
            PUT32(low, bits);
        }
    }
    return 1;
}

/* No lease: what gran_send just wrote at `pcm`, mixed here into the packet it stands in. */
static __attribute__((noinline)) void gran_unsend(StereoSum *mix, int32_t *pcm, unsigned n)
{
    const Half *head = (const Half *)(const void *)pcm;
    unsigned control = GET16(head), runs = control & 7u;
    const Half *data = head++ + send_heads(runs) + (control & 8u ? send_residual(n) : 0u);
    for (unsigned i = 0; i < n; ++i) {
        mix[i].mid = control & 8u ? mix[i].mid - SEND_BIAS : 0;
        mix[i].side = control & 8u ? mix[i].side - SEND_BIAS : 0;
    }
    for (; runs; --runs, head += 5) {
        unsigned run = GET16(head), count = run & 31u, stereo = !(run >> 12 & 1u);
        const uint16_t *win = gran_shapes[run >> 10 & 3u];
        const uint8_t *q = (const uint8_t *)data;
        StereoSum *to = mix + (run >> 5 & 31u);
        GranGrain g = {.ph = GET16(head + 2) << 8 | GET16(head + 3) >> 8, .phs = (GET16(head + 3) & 255u) << 16 | GET16(head + 4),
                       .pan = 2 * (int32_t)(int16_t)GET16(head + 1)};
        data += send_words(count, stereo);
        if (stereo) {
            stereo_page(&g, q, 2, 0, 1, 0, win, to, count);
            continue;
        }
        int32_t cs = -g.pan / 2, cm = 32768 - (g.pan < 0 ? -g.pan : g.pan) / 2;
        for (unsigned i = 0; i < count; ++i, q += 2, g.ph += g.phs) {
            int32_t v = (GRAN_RD16(q) * win[g.ph >> 16 & 255u]) >> 15;
            to[i].mid += (v * cm) >> 15;
            to[i].side += (v * cs) >> 15;
        }
    }
    mix_out(mix, pcm, n);
}
