/* SPDX-License-Identifier: MIT
 * SYNTIZ on the DSP, the ColdFire's end (engine.asm is the other). The tables stay in this image: each block sends the
 * samples it reads, not the wave, so a wave change needs no upload and the DSP keeps no table. Every phase is
 * advanced here exactly as wave_play does, so either side can render the next block.
 * Included after engine.c, whose helpers it uses; machine.c calls wave_dsp where it calls wave_play, and plays the
 * block itself when that returns 0.
 *
 * The packer renders a track twice a frame, up to a trig and from it, but the DSP reads the record once: the first
 * half is held here and both go out together, under one write lease. FEATURE is the base's site-5 bit, which the
 * includer names: none is free today (README.md). */
#ifndef RECORDS
#include "stock_hook_write_lease.h"
#define RECORDS 0x80001c90u  /* the packer's records: 336 bytes a track, two sets */
#define PING (*(volatile uint32_t *)0x800000e0u)
#endif
#define SIGN 0x57560000u
#define HALVES 168u          /* a track's record */
#define TAPS 828u            /* the DSP's chorus line, 552 packed Y words */
#define FRESH 1u
#define CLEAR 2u
#define LANES 4u

static const uint16_t lines[3] = { 0x7a5, 0x9cd, 0xcc1 };   /* Y free on both cores beside every ledger claim */
static struct { uint8_t owner; uint16_t used; } line_of[2][3];
static uint16_t place[8];    /* each track's write position in its line */
static uint16_t clock;       /* frames */
static uint8_t last;         /* the last track rendered: the packer takes them in order */
static uint8_t took;         /* a bit a track: the DSP made its last block */
static struct { uint8_t track, start; uint16_t halves, seg[HALVES / 2 + 36]; } held;

static inline void pair(uint16_t *p, uint32_t v)
{
#ifdef __mcoldfire__
    *(uint32_t __attribute__((may_alias)) *)p = v;
#else
    p[0] = (uint16_t)(v >> 16), p[1] = (uint16_t)v;
#endif
}
static inline uint32_t two(uint32_t a, uint32_t b) { return a << 16 | (b & 0xffffu); }

/* The line of a track, found or taken: -1 when three other tracks of its core use theirs. *flags gains CLEAR. */
static int line_for(unsigned track, unsigned *flags)
{
    unsigned core = track >> 2 & 1u;
    int spare = -1;
    for (unsigned i = 0; i < 3u; ++i) {
        if (line_of[core][i].owner == track + 1u) return line_of[core][i].used = clock, (int)i;
        if (!line_of[core][i].owner || (uint16_t)(clock - line_of[core][i].used) > 1u) spare = (int)i;
    }
    if (spare >= 0) line_of[core][spare].owner = (uint8_t)(track + 1u), line_of[core][spare].used = clock, place[track] = 0, *flags |= CLEAR;
    return spare;
}

/* An oscillator: its increment and phase, and the phase n samples on. */
static inline uint16_t *voice(uint16_t *to, uint32_t *ph, uint32_t inc, unsigned n)
{
    pair(to, inc), pair(to + 2, *ph), *ph += inc * n;
    return to + 4;
}
static __attribute__((noinline)) uint16_t *lane(uint16_t *to, const int16_t *tab, uint32_t *ph, uint32_t inc, unsigned n)
{
    uint32_t p = *ph;
    do *to++ = (uint16_t)tab[p >> 23], p += inc; while (--n);
    *ph = p;
    return to;
}
static __attribute__((noinline)) uint16_t *morph_lane(uint16_t *to, const int16_t *tab, const int16_t *old, uint32_t *ph,
                                                      uint32_t inc, unsigned n)
{
    uint32_t p = *ph;
    unsigned step = n;
    do { unsigned i = p >> 23; to[step] = (uint16_t)old[i], *to++ = (uint16_t)tab[i], p += inc; } while (--n);
    *ph = p;
    return to + step;
}
static __attribute__((noinline)) uint16_t *table_lanes(uint16_t *to, Wave *w, const WaveControls *c, int32_t m, unsigned n)
{
    unsigned t = c->table >> 2, sync = c->sync, step = n;
    const int16_t *a = wave_tables[t], *b = wave_tables[(t + 1u) & (WAVE_TABLES - 1u)];
    uint32_t pm = w->ph[0], ps = w->ph[1], inc = w->inc, si = w->i[0];
    do {
        unsigned i = (sync ? ps : pm) >> 23;
        if (m) to[step] = (uint16_t)b[i];
        *to++ = (uint16_t)a[i];
        uint32_t next = pm + inc;
        ps = next < pm ? 0u : ps + si;
        pm = next;
    } while (--n);
    w->ph[0] = pm, w->ph[1] = ps;
    return m ? to + step : to;
}

/* One segment of n samples, and the state after it. 0: no chorus line is free, nothing moved. */
static uint16_t *segment(uint16_t *to, unsigned track, Wave *w, const WaveControls *c, unsigned n, unsigned flags)
{
    uint16_t *p = to;
    unsigned words;
    if (!audible(w->inc)) { pair(p, two(n | flags << 8, 2u << 8)); return p + 2; }
    if (c->model == WAVE_MORPH) {
        unsigned a = c->table >> 2, b = c->wav2 >> 2;
        if (!w->armed) w->ta = (uint8_t)a, w->tb = (uint8_t)b, w->armed = 1, w->fade = 0;
        if (a != w->ta || b != w->tb) {
            if (c->fade) w->fa = w->ta, w->fb = w->tb, w->fade = 1u << 24;
            w->ta = (uint8_t)a, w->tb = (uint8_t)b;
        }
        pair(p + 2, (uint32_t)w->g4 << 16), pair(p + 4, (uint32_t)w->ga);
        pair(p + 6, two((4095u << w->sh1) & 4095u, (uint32_t)w->gd >> w->sh1));
        pair(p + 8, two((4095u << w->sh2) & 4095u, (uint32_t)w->gt >> w->sh2));
        uint32_t p2 = c->wid ? w->ph[1] : w->ph[0];
        if (w->fade) {
            uint32_t span = w->off * n;
            pair(p + 10, w->fade), pair(p + 12, w->off);
            w->fade = w->fade > span ? w->fade - span : 0u, flags |= LANES;
            to = morph_lane(p + 14, wave_tables[a], wave_tables[w->fa], &w->ph[0], w->inc, n);
            to = morph_lane(to, wave_tables[b], wave_tables[w->fb], &p2, w->i[0], n);
        } else to = lane(lane(p + 14, wave_tables[a], &w->ph[0], w->inc, n), wave_tables[b], &p2, w->i[0], n);
        w->ph[1] = p2;
        pair(p, two(n | flags << 8, 14u << 8 | 5u));
        return to;
    }
    int line = 0;
    if ((c->model == WAVE_ENS || c->model == WAVE_CHOIR) && (line = line_for(track, &flags)) < 0) return 0;
    pair(p + 2, two((uint32_t)w->g4, (uint32_t)w->sg1)), pair(p + 4, two((uint32_t)w->sg2, (uint32_t)w->ga));
    pair(p + 6, w->inc), pair(p + 8, w->sub), pair(p + 10, w->sub2);
    w->sub += w->si1 * n, w->sub2 += w->si2 * n;
    switch (c->model) {
    case WAVE_TABLE: {
        int32_t m = w->ga;
        if (c->msweep) {
            int32_t x = (int32_t)w->sweep >> 15;
            m = x < 0 ? -x : x, m = m > 32767 ? 32767 : m;
            w->sweep += c->msweep * 3896u * n;
        }
        if (m) flags |= LANES;
        pair(p + 12, (uint32_t)m << 16);
        to = table_lanes(p + 14, w, c, m, n), words = 14;
        break;
    }
    case WAVE_ENS: case WAVE_CHOIR: {
        unsigned at = place[track];
        pair(p + 12, two((uint32_t)w->gb, w->voices)), pair(p + 14, w->off), pair(p + 16, two((uint32_t)w->gd, (uint32_t)w->gt));
        for (unsigned j = 0; j < 2u; ++j) {
            unsigned tap = (unsigned)(485 * 256 + ((43520 * sine(w->lfo + j * 0x40000000u)) >> 14));
            int from = (int)at - (int)(tap >> 8) - 1;
            pair(p + 18 + 2 * j, two((uint32_t)(from < 0 ? from + (int)TAPS : from), tap & 255u));
        }
        w->lfo += 19478u * n;
        pair(p + 22, two(at, lines[line]));
        at += n, place[track] = (uint16_t)(at >= TAPS ? at - TAPS : at);
        to = p + 24, words = 24;
        if (c->model == WAVE_CHOIR) for (unsigned v = 0; v < w->voices; ++v) to = lane(to, wave_tables[c->table >> 2], &w->ph[v], w->i[v], n);
        else { for (unsigned v = 0; v < w->voices; ++v) to = voice(to, &w->ph[v], w->i[v], n); words = (unsigned)(to - p); }
        break;
    }
    case WAVE_PULSE:
        pair(p + 12, width(w, c, n));
        to = voice(p + 14, &w->ph[0], w->inc, n);
        if (w->ga) to = voice(voice(to, &w->ph[1], w->i[0], n), &w->ph[2], w->i[1], n);
        words = (unsigned)(to - p);
        break;
    default:
        pair(p + 12, (uint32_t)w->gb << 16);
        to = voice(p + 14, &w->ph[0], w->inc, n);
        if (w->ga) to = voice(voice(to, &w->ph[1], w->i[0], n), &w->ph[2], w->i[1], n);
        else to += 8;
        if (w->gb) to = voice(voice(to, &w->ph[3], w->i[2], n), &w->ph[4], w->i[3], n);
        words = (unsigned)(to - p);
    }
    pair(p, two(n | flags << 8, words << 8 | (c->model + 1u)));
    return to;
}

/* Back to the ColdFire's renderer: the output stage and the chorus start from rest, as their last values are the DSP's. */
static int by_coldfire(Wave *w, unsigned track)
{
    if (took >> track & 1u) {
        took &= (uint8_t)~(1u << track);
        w->sx = w->sf = w->ex = w->dcx = w->dcy = 0;
        for (unsigned k = 0; k < WAVE_DELAY; ++k) w->line[k] = 0;
    }
    return 0;
}
static __attribute__((noinline, noclone)) void wave_dsp_end(struct mw_controller_write_lease *lease)
{
    modwerk_controller_write_end(lease);
    __asm__ volatile("");    /* a real call: the base's trust row names its return address */
}
/* One packer call: n samples from start, their header at h. 1: the DSP plays them. */
int __attribute__((noinline, noclone)) wave_dsp(Wave *w, const WaveControls *c, unsigned track, uint32_t *h, unsigned start, unsigned n)
{
    if (start + n != 16u) {
        if (!(took >> track & 1u)) return by_coldfire(w, track);
        uint16_t *end = segment(held.seg, track, w, c, n, 0);
        if (!end) return by_coldfire(w, track);
        for (unsigned i = 0; i < 2u * n; ++i) h[4 + i] = 0;  /* what plays if the engine goes before the second half */
        held.track = (uint8_t)track, held.start = (uint8_t)n, held.halves = (uint16_t)(((unsigned)(end - held.seg) + 1u) & ~1u);
        return 1;
    }
    if (track <= last) ++clock;
    last = (uint8_t)track;
    uint32_t *base = (uint32_t *)((uint8_t *)(uintptr_t)RECORDS + 336u * track + (PING ? 0xa80u : 0u));
    unsigned mine = held.start == start && held.track == track, fresh = took >> track & 1u ? 0u : FRESH;
    held.start = 0;
    if (start && !mine) {                                   /* a note's first frame: stock's silence up to the trig */
        unsigned quiet = h == base + 4 + 2 * start && base[0] == start;
        for (unsigned i = 0; quiet && i < 2u * start; ++i) quiet = !base[4 + i];
        if (!quiet) return took |= (uint8_t)(1u << track), 0;  /* the ColdFire made the first half: the DSP from the next frame */
    }
    struct mw_controller_write_lease lease;
    if (modwerk_controller_write_begin((uintptr_t)wave_dsp, FEATURE, &lease) != 1) return by_coldfire(w, track);
    uint16_t *rec = (uint16_t *)base, *to = rec + 4;
    if (start) {
        if (mine) for (unsigned i = 0; i < held.halves; i += 2) pair(to + i, two(held.seg[i], held.seg[i + 1]));
        else pair(to, two(start, 2u << 8));
        to += mine ? held.halves : 2;
    }
    uint16_t *end = segment(to, track, w, c, n, fresh);
    if (end) pair(rec, SIGN | (start ? (uint32_t)(to - rec) : 0u)), pair(rec + 2, SIGN), took |= (uint8_t)(1u << track);
    wave_dsp_end(&lease);
    return end ? 1 : by_coldfire(w, track);
}
