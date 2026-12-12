/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "engine.h"

static const signed char scale_steps[SL_SCALES][13] = {
    /* the intervals of one octave, ended by -1 */
    { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1 },   /* CHROM */
    { 0, 2, 4, 5, 7, 9, 11, -1 },                   /* MAJOR */
    { 0, 2, 3, 5, 7, 8, 10, -1 },                   /* MINOR */
    { 0, 2, 3, 5, 7, 9, 10, -1 },                   /* DORIAN */
    { 0, 2, 4, 5, 7, 9, 10, -1 },                   /* MIXO */
    { 0, 2, 4, 7, 9, -1 },                          /* MAJPEN */
    { 0, 3, 5, 7, 10, -1 },                         /* MINPEN */
};

static const char *const scale_names[SL_SCALES] = {
    "CHROM", "MAJOR", "MINOR", "DORIAN", "MIXO", "MAJPEN", "MINPEN"
};

void sl_defaults(sl_track *t)
{
    t->reg = 0x5a3c;
    t->len = 16;
    t->mut = 10;
    t->scale = 6;
    t->range = 8;
    t->gate = 0;
    t->vel = 0;
    t->div = 0;
    t->on = 0;
    t->count = 0;
}

unsigned int sl_rand(unsigned int *state)
{
    unsigned int x = *state ? *state : 0x2545f491u;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    *state = x;
    return x;
}

unsigned short sl_mask(unsigned int len)
{
    if (len < SL_LEN_MIN)
        len = SL_LEN_MIN;
    if (len > SL_LEN_MAX)
        len = SL_LEN_MAX;
    return (unsigned short)((1u << len) - 1u);
}

int sl_div_steps(unsigned int div)
{
    return div == 0 ? 1 : div == 1 ? 2 : 4;
}

void sl_shift(sl_track *t, unsigned int *rng)
{
    unsigned int len = t->len, bit;
    unsigned short mask = sl_mask(len);
    if (len < SL_LEN_MIN || len > SL_LEN_MAX)
        len = len < SL_LEN_MIN ? SL_LEN_MIN : SL_LEN_MAX;
    bit = (t->reg >> (len - 1)) & 1u;
    if (t->mut && sl_rand(rng) % SL_MUT_MAX < t->mut)
        bit ^= 1u;
    t->reg = (unsigned short)(((t->reg << 1) | bit) & mask);
}

void sl_unshift(sl_track *t)
{
    unsigned int len = t->len < SL_LEN_MIN ? SL_LEN_MIN : t->len > SL_LEN_MAX ? SL_LEN_MAX : t->len;
    unsigned short mask = sl_mask(len);
    unsigned int reg = t->reg & mask;
    t->reg = (unsigned short)(((reg >> 1) | ((reg & 1u) << (len - 1))) & mask);
}

int sl_advance(sl_track *t, unsigned int *rng)
{
    if (++t->count < sl_div_steps(t->div))
        return 0;
    t->count = 0;
    sl_shift(t, rng);
    return 1;
}

unsigned int sl_value(const sl_track *t)
{
    unsigned short mask = sl_mask(t->len);
    return ((unsigned int)(t->reg & mask) * 255u) / mask;
}

static int scale_note(unsigned int scale, int degree)
{
    const signed char *s = scale_steps[scale < SL_SCALES ? scale : 0];
    int n = 0, octave, i;
    while (s[n] >= 0)
        n++;
    octave = degree / n;
    i = degree % n;
    return octave * 12 + s[i];
}

void sl_step_of(const sl_track *t, int note_base, int vel_base, sl_step *out)
{
    unsigned int v = sl_value(t);
    int degree = (int)(v * (t->range + 1u) / 256u), note, vel;
    note = note_base + scale_note(t->scale, degree);
    out->note = (signed char)(note < 0 ? 0 : note > 127 ? 127 : note);
    vel = vel_base + (((int)v - 128) * (int)t->vel) / 128;
    out->vel = (signed char)(vel < 1 ? 1 : vel > 127 ? 127 : vel);
    /* GATE: the lower the register reads, the likelier a trig; 127 plays
     * every step, 1 almost none. */
    out->on = (signed char)(t->gate == 0 || v * SL_GATE_MAX < (unsigned int)t->gate * 256u);
}

const char *sl_scale_name(unsigned int scale)
{
    return scale_names[scale < SL_SCALES ? scale : 0];
}
