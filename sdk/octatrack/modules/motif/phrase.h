/* SPDX-License-Identifier: MIT
 * Copyright (c) 2026 Octamod contributors
 * A phrase is calculated only on an edit. Rhythm, melodic contour, the
 * reading path and variations have independent, repeatable random streams. */
#pragma once
#include <stdint.h>

#define MOTIF_STEPS 64u
#define COUNT(a) (sizeof(a) / sizeof((a)[0]))
typedef struct {
    uint8_t type, density, root, scale, gate, accent;
    uint8_t span, offset, rotation, repeat, direction, path, variation;
} MotifParams;
typedef struct {
    uint8_t active, hold, volume;
    int8_t pitch; /* semitones relative to the octave's C */
} MotifStep;
typedef struct {
    MotifStep steps[MOTIF_STEPS];
    uint8_t length;
} MotifPhrase;

enum { BASS, ACID, DUB, FUNK, CLAVE, EUCLID, BREAK, ARP, RISE, FALL, WALK, CLASSIC, PENDULUM, LEAP, SPACE, DICE };
static const char type_names[][5] = {
    "BASS", "ACID", "DUB", "FUNK", "CLAV", "EUCL", "BRK", "ARP",
    "RISE", "FALL", "WALK", "VECT", "PEND", "LEAP", "SPCE", "DICE"
};
static const char scale_names[][5] = {
    "CHR", "MIN", "MAJ", "DOR", "PENT", "MPEN", "PHRY", "LYD", "MIX", "HMIN", "BLUE", "WHOL", "DIM"
};
/* Pitch classes above the root, bit zero is the tonic. */
static const uint16_t scales[] = {
    0xfff, 0x5ad, 0xab5, 0x6ad, 0x4a9, 0x295, 0x5ab, 0xad5, 0x6b5, 0x9ad, 0x4e9, 0x555, 0x6db
};
enum { ROW, SNAKE, COL, WEAVE, SPIRAL, DIAG, FOLD, SKIP, SHUFFLE };
static const char path_names[][5] = {"ROW", "SNAK", "COL", "WEAV", "SPIR", "DIAG", "FOLD", "SKIP", "SHUF"};

static uint32_t mix(uint32_t x)
{
    x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15;
    x *= 0x846ca68bu; return x ^ (x >> 16);
}

/* Read a 4x4 pitch grid in each block. Skip missing cells in a short last
 * block, so every path is a permutation even in 5/8 or 7/8. */
static void read_path(uint8_t *order, unsigned length, unsigned path, uint32_t seed)
{
    static const uint8_t spiral[] = {0,1,2,3,7,11,15,14,13,12,8,4,5,6,10,9};
    static const uint8_t diagonal[] = {0,1,4,8,5,2,3,6,9,12,13,10,7,11,14,15};
    for (unsigned base = 0; base < length; base += 16) {
        unsigned end = base;
        for (unsigned i = 0; i < 16; ++i) {
            unsigned x = i % 4, y = i / 4, cell = i;
            switch (path) {
            case SNAKE: cell = y * 4 + (y & 1 ? 3 - x : x); break;
            case COL: cell = x * 4 + y; break;
            case WEAVE: cell = (y & 1 ? 3 - x : x) * 4 + y; break;
            case SPIRAL: cell = spiral[i]; break;
            case DIAG: cell = diagonal[i]; break;
            case FOLD: cell = i & 1 ? 15 - i / 2 : i / 2; break;
            case SKIP: cell = (5 * i) % 16; break;
            }
            if (base + cell < length) order[end++] = (uint8_t)(base + cell);
        }
        if (path == SHUFFLE) {
            for (unsigned i = end - 1; i > base; --i) {
                unsigned j = base + mix(seed ^ (i + 1u) * 0xd168aae1u) % (i - base + 1);
                uint8_t tmp = order[i]; order[i] = order[j]; order[j] = tmp;
            }
        }
    }
}

/* Rank the skeleton before its fills. Exact pulses for EUCL, otherwise one
 * stable ranking per seed, so increasing density keeps earlier hits. */
static unsigned pulse_rank(unsigned type, unsigned i, unsigned roll)
{
    static const uint16_t skeleton[] = {
        0x1111, 0x4949, 0x4444, 0x2491, 0x1449, 0, 0x4951, 0x5555,
        0x0101, 0x0101, 0x1111, 0, 0x4141, 0x4925, 0x0001, 0
    };
    if (type == CLASSIC) return (roll & 65535u) + (i % 4 ? 11u * 2048u : 0u);
    if (type == DICE) return roll & 65535u;
    unsigned tier = (skeleton[type] >> (i % 16)) & 1u ? 0u : (i & 1u) ? 2u : 1u;
    if (type == ACID || type == BREAK || type == FUNK) tier = tier == 0 ? 0 : 1;
    return tier * 65536u + (roll & 65535u);
}

static void rhythm(uint8_t *hits, unsigned period, unsigned type, unsigned density, uint32_t seed)
{
    unsigned count = (period * density + 8u) / 16u;
    if (!count) return;
    if (type == EUCLID) {
        for (unsigned i = 0; i < period; ++i) hits[i] = (i * count) % period < count;
        return;
    }
    uint8_t order[MOTIF_STEPS];
    uint32_t ranks[MOTIF_STEPS];
    for (unsigned i = 0; i < period; ++i) {
        ranks[i] = pulse_rank(type, i, mix(seed ^ (0x9e3779b9u * (i + 1u))));
        unsigned j = i;
        while (j && ranks[order[j - 1]] > ranks[i]) { order[j] = order[j - 1]; --j; }
        order[j] = (uint8_t)i;
    }
    for (unsigned i = 0; i < count; ++i) hits[order[i]] = 1;
}

typedef struct {
    int8_t note[25];
    unsigned count, home, fifth;
} Palette;

static unsigned nearest(const Palette *p, int target)
{
    unsigned best = 0;
    int distance = 100;
    for (unsigned i = 0; i < p->count; ++i) {
        int d = p->note[i] - target;
        if (d < 0) d = -d;
        if (d < distance) { best = i; distance = d; }
    }
    return best;
}

/* Once per phrase. With no scale tone in a narrow window, use the nearest
 * scale tone. Keep the tonic and fifth near the middle of the window. */
static void palette(Palette *p, const MotifParams *v)
{
    int center = (int)v->offset - 12, distance = 100, closest = 0;
    p->count = 0;
    for (int pitch = -12; pitch <= 12; ++pitch) {
        unsigned pc = (unsigned)(pitch + 24 - v->root) % 12;
        if (!((scales[v->scale] >> pc) & 1u)) continue;
        int d = pitch - center;
        if (d < 0) d = -d;
        if (d <= v->span) p->note[p->count++] = (int8_t)pitch;
        if (d < distance) { closest = pitch; distance = d; }
    }
    if (!p->count) p->note[p->count++] = (int8_t)closest;
    int tonic = v->root;
    while (tonic - center > 6) tonic -= 12;
    while (center - tonic > 6) tonic += 12;
    p->home = nearest(p, tonic);
    p->fifth = nearest(p, tonic + 7 <= p->note[p->count - 1] ? tonic + 7 : tonic - 5);
}

/* Reflect at the edges instead of sticking to the top or bottom note. */
static unsigned fold(int degree, unsigned n)
{
    if (n == 1) return 0;
    unsigned cycle = 2 * (n - 1);
    unsigned pos = (unsigned)(degree < 0 ? -degree : degree) % cycle;
    return pos < n ? pos : cycle - pos;
}

static unsigned contour(const Palette *p, const MotifParams *v, unsigned i, unsigned prev,
                        unsigned phase, uint32_t r)
{
    unsigned n = p->count, home = p->home, random = (r >> 8) % n;
    int step = (int)((r >> 5) % 5) - 2;
    switch (v->type) {
    case BASS: return i % 4 == 0 || (r & 3u) == 0 ? home : (r & 1u) ? p->fifth : fold((int)home + step, n);
    case ACID: return i % 8 == 0 ? home : r % 5 == 0 ? random : r % 3 == 0 ? p->fifth : fold((int)prev + step, n);
    case DUB: return i % 4 == 2 ? home : (r & 3u) ? p->fifth : random;
    case FUNK: return i % 4 == 0 ? home : (r & 1u) ? fold((int)home - 1, n) : random;
    case CLAVE: return (r & 1u) ? p->fifth : fold((int)home + step, n);
    case EUCLID: return i == 0 ? home : fold((int)prev + step, n);
    case BREAK: return i % 4 == 0 ? home : i % 4 == 2 ? p->fifth : random;
    case ARP: return (home + 2 * ((phase + i) % 4)) % n;
    case RISE: return (phase + i) % n;
    case FALL: return n - 1 - (phase + i) % n;
    case WALK: return i == 0 ? home : fold((int)prev + step, n);
    case CLASSIC: {
        if ((r & 15u) >= 11) return random;
        int pitch = (int)(((r >> 4) & 3u) ? v->root : (v->root + 7u) % 12u);
        if ((r >> 6) & 1u) pitch -= 12;
        int dist = pitch - ((int)v->offset - 12);
        if (dist < -v->span || dist > v->span) return random;
        unsigned k = nearest(p, pitch);
        return p->note[k] == pitch ? k : random;
    }
    case PENDULUM: return fold((int)(i + phase), n);
    case LEAP: return i & 1 ? n - 1 - random / 2 : random / 2;
    case SPACE: return i % 8 == 0 ? home : fold((int)home + 2 * step, n);
    default: return random;
    }
}

static int motif_generate(MotifPhrase *out, const MotifParams *v,
                           unsigned length, unsigned velocity, uint32_t seed)
{
    if (!length || length > MOTIF_STEPS || velocity > 127) return 0;
    unsigned period = v->repeat && v->repeat < length ? v->repeat : length;
    uint8_t hits[MOTIF_STEPS], order[MOTIF_STEPS], degrees[MOTIF_STEPS];
    for (unsigned i = 0; i < period; ++i) hits[i] = 0;
    rhythm(hits, period, v->type, v->density, seed);
    read_path(order, period, v->path, seed);
    Palette pitches;
    palette(&pitches, v);
    unsigned phase = mix(seed) % pitches.count, last = pitches.home;
    for (unsigned i = 0; i < period; ++i) {
        uint32_t r = mix(seed ^ (0x85ebca6bu * (i + 1u)) ^ 0xb5297a4du);
        last = contour(&pitches, v, i, last, phase, r);
        degrees[i] = (uint8_t)last;
    }
    out->length = (uint8_t)length;
    unsigned rotation = v->rotation % length;
    for (unsigned i = 0; i < length; ++i) {
        unsigned pos = (i + length - rotation) % length;
        if (v->direction) pos = length - 1u - pos;
        unsigned j = pos % period;
        MotifStep *s = &out->steps[i];
        s->active = hits[j];
        if (!s->active) { s->pitch = 0; continue; }
        uint32_t r = mix(seed ^ (0x85ebca6bu * (j + 1u)) ^ 0xb5297a4du);
        unsigned degree = degrees[order[j]];
        /* Keep the first statement intact. Without a repeat keep beat one,
         * then vary responses in scale steps, leaving the rhythm alone. */
        if (v->variation && pos >= (period < length ? period : 4u)) {
            uint32_t answer = mix((seed + 1u) * 0x7575b6d5u ^ (pos + 1u) * 0x91e10da5u);
            if ((answer & 127u) < v->variation || v->variation == 127) {
                int interval = 1 + (int)((answer >> 8) % (1u + v->variation / 32u));
                degree = fold((int)degree + (answer & 128u ? interval : -interval), pitches.count);
                r = answer;
            }
        }
        s->pitch = pitches.note[degree];
        unsigned strong = j % 4 == 0 || ((r >> 20) & 3u) == 0;
        unsigned gate = 2u + (r >> 24) % 3u;
        if (v->type == DUB || v->type == FUNK) gate = strong ? 3 : 1;
        if (v->type == ACID) gate = (r & 3u) ? 2 : 4;
        if (v->type == SPACE) gate = 4;
        s->hold = (uint8_t)(v->gate * gate / 4);
        unsigned level = strong ? velocity : velocity * (254u - v->accent) / 254u;
        s->volume = (uint8_t)(velocity && !level ? 1 : level);
    }
    return 1;
}
