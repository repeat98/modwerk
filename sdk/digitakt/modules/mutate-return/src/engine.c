/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Mutate Return: the mutation engine (see engine.h). */
#include "engine.h"

const unsigned short mutret_scale_mask[MR_SCALES] = {
    0xfff,                                          /* CHROM */
    (1 << 0) | (1 << 2) | (1 << 4) | (1 << 5) | (1 << 7) | (1 << 9) | (1 << 11),   /* MAJOR */
    (1 << 0) | (1 << 2) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 8) | (1 << 10),   /* MINOR */
    (1 << 0) | (1 << 2) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 9) | (1 << 10),   /* DORIAN */
    (1 << 0) | (1 << 1) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 8) | (1 << 10),   /* PHRYG */
    (1 << 0) | (1 << 2) | (1 << 4) | (1 << 5) | (1 << 7) | (1 << 9) | (1 << 10),   /* MIXO */
    (1 << 0) | (1 << 2) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 8) | (1 << 11),   /* HARMIN */
    (1 << 0) | (1 << 2) | (1 << 4) | (1 << 7) | (1 << 9),                         /* MAJPEN */
    (1 << 0) | (1 << 3) | (1 << 5) | (1 << 7) | (1 << 10),                        /* MINPEN */
    (1 << 0) | (1 << 7),                                                          /* FIFTH */
};
const char *const mutret_scale_name[MR_SCALES] = {
    "CHROM", "MAJOR", "MINOR", "DORIA", "PHRYG", "MIXO", "HMIN", "MAPEN", "MIPEN", "FIFTH"
};
const unsigned char mutret_every_loops[MR_EVERIES] = { 1, 2, 4, 8, 16 };

void mutret_defaults_init(mutret_settings *s)
{
    s->amount = 40;
    s->trig = 0;
    s->note = 2;
    s->vel = 32;
    s->len = 0;
    s->time = 0;
    s->every = 0;
    s->order = 16;
    s->root = 0;
    s->scale = 0;
    s->mode = MR_DRIFT;
    s->keep = MR_KEEP_OFF;
}

mutret_u32 mutret_rand(mutret_u32 *state)
{
    mutret_u32 x = *state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    return *state = x;
}

void mutret_seed(mutret_u32 *state, mutret_u32 seed)
{
    *state = seed ? seed : 0x9e3779b9u;
}

/* p out of 127: 0 never, 127 always. */
static int chance(mutret_u32 *rng, int p)
{
    if (p <= 0)
        return 0;
    if (p >= 127)
        return 1;
    return (int)((mutret_rand(rng) >> 8) % 127u) < p;
}

/* A whole number in -r..r. */
static int spread(mutret_u32 *rng, int r)
{
    if (r <= 0)
        return 0;
    return (int)((mutret_rand(rng) >> 8) % (mutret_u32)(2 * r + 1)) - r;
}

static int clampi(int v, int lo, int hi)
{
    return v < lo ? lo : v > hi ? hi : v;
}

static int in_scale(int n, int root, int scale)
{
    int pc = ((n - root) % 12 + 12) % 12;
    return (mutret_scale_mask[scale] >> pc) & 1;
}

int mutret_scale_move(int n, int k, int root, int scale)
{
    if ((unsigned)scale >= MR_SCALES)
        scale = 0;
    n = clampi(n, 0, 127);
    while (n > 0 && !in_scale(n, root, scale))
        n--;
    while (n < 127 && !in_scale(n, root, scale))   /* nothing of the scale below: the first one above */
        n++;
    while (k > 0) {
        int m = n + 1;
        while (m <= 127 && !in_scale(m, root, scale))
            m++;
        if (m > 127)
            break;
        n = m;
        k--;
    }
    while (k < 0) {
        int m = n - 1;
        while (m >= 0 && !in_scale(m, root, scale))
            m--;
        if (m < 0)
            break;
        n = m;
        k++;
    }
    return n;
}

/* How many scale notes lie between a and b (positive when b is above a), both first moved onto the scale. */
static int scale_distance(int a, int b, int root, int scale)
{
    int d = 0, n = mutret_scale_move(a, 0, root, scale), m = mutret_scale_move(b, 0, root, scale);
    while (n < m) { n = mutret_scale_move(n, 1, root, scale); d++; }
    while (n > m) { n = mutret_scale_move(n, -1, root, scale); d--; }
    return d;
}

int mutret_same(const mutret_step *a, const mutret_step *b)
{
    if (a->on != b->on)
        return 0;
    if (!a->on)
        return 1;
    return a->note == b->note && a->vel == b->vel && a->len == b->len && a->micro == b->micro;
}

static int resolve(signed char v, signed char def, int fallback)
{
    if (v >= 0)
        return v;
    return def >= 0 ? def : fallback;
}

/* One field drifts or wobbles around its snapshot value c within c-r..c+r, inside lo..hi. */
static int wander(const mutret_settings *s, mutret_u32 *rng, int cur, int c, int r, int lo, int hi)
{
    int v;
    if (s->mode == MR_WOBBLE)
        v = c + spread(rng, r);
    else {
        int stepr = r / 4 > 0 ? r / 4 : 1;
        v = clampi(cur + spread(rng, stepr), c - r, c + r);
    }
    return clampi(v, lo, hi);
}

int mutret_mutate(const mutret_settings *s, mutret_u32 *rng, int step, int chaos, const mutret_step *snap,
              const mutret_step *cur, const mutret_defaults *def, mutret_step *out)
{
    int beat = (s->keep == MR_KEEP_BEAT || s->keep == MR_KEEP_BOTH) && (step & 3) == 0;
    int keep_empty = (s->keep == MR_KEEP_TRIGS || s->keep == MR_KEEP_BOTH) && !snap->on;
    *out = *cur;
    if (!out->on)                       /* an empty step holds no fields */
        out->note = out->vel = out->len = -1, out->micro = 0;

    /* ORDER: each field that differs from the snapshot may return to it. */
    if (s->order > 0 && !mutret_same(out, snap)) {
        if (out->on != snap->on) {
            if (chance(rng, s->order))
                *out = *snap;
        } else if (out->on) {
            if (out->note != snap->note && chance(rng, s->order)) out->note = snap->note;
            if (out->vel != snap->vel && chance(rng, s->order)) out->vel = snap->vel;
            if (out->len != snap->len && chance(rng, s->order)) out->len = snap->len;
            if (out->micro != snap->micro && chance(rng, s->order)) out->micro = snap->micro;
        }
    }

    /* ORDER at its top returns the step and holds the chaos off, whatever AMOUNT is. */
    if (s->order >= MR_ORDER_ALL)
        return !mutret_same(out, cur);

    /* CHAOS: on the passes EVERY allows, the step may change. Protected steps stay as they are. */
    if (chaos && !beat && chance(rng, s->amount)) {
        if (s->trig > 0 && chance(rng, s->trig)) {
            if (out->on)
                out->on = 0, out->note = out->vel = out->len = -1, out->micro = 0;
            else if (!keep_empty) {
                if (snap->on)
                    *out = *snap;
                else
                    out->on = 1, out->note = out->vel = out->len = -1, out->micro = 0;
            }
        }
        if (out->on) {
            int base_note = resolve(snap->on ? snap->note : -1, def->note, 60);
            int base_vel = resolve(snap->on ? snap->vel : -1, def->vel, 100);
            int base_len = resolve(snap->on ? snap->len : -1, def->len, 6);
            int base_micro = snap->on ? snap->micro : 0;
            if (s->note > 0) {
                int r = s->note > MR_NOTE_MAX ? MR_NOTE_MAX : s->note, k, n;
                int now = resolve(out->note, def->note, base_note);
                if (s->mode == MR_WOBBLE)
                    k = spread(rng, r);
                else
                    k = clampi(scale_distance(base_note, now, s->root, s->scale) + spread(rng, 1), -r, r);
                n = mutret_scale_move(base_note, k, s->root, s->scale);
                out->note = (signed char)n;
            }
            if (s->vel > 0) {
                int r = (s->vel + 1) / 2;
                out->vel = (signed char)wander(s, rng, resolve(out->vel, def->vel, base_vel), base_vel, r, 1, 127);
            }
            if (s->len > 0) {
                int r = (s->len * 16 + 126) / 127;
                out->len = (signed char)wander(s, rng, resolve(out->len, def->len, base_len), base_len, r, 0, MR_LEN_MAX);
            }
            if (s->time > 0) {
                int r = (s->time * MR_MICRO_MAX + 126) / 127;
                out->micro = (signed char)wander(s, rng, out->micro, base_micro, r, -MR_MICRO_MAX, MR_MICRO_MAX);
            }
        }
    }
    return !mutret_same(out, cur);
}
