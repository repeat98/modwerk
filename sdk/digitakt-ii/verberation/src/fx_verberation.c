/* SPDX-License-Identifier: MIT
 * Sam Banks' VERBERATION, octabam ad1523f2 (MIT), after Émilie Gillet's
 * Clouds reverb. Digitakt II adaptation, Copyright 2026 Jannik Aßfalg.
 * See LICENSE and the pinned model in effect.json. No firmware data. */
#include "fx_verberation.h"

enum { TIME, DIFF, GATE, HP, LP, MIX, TYPE, SIZE, PRE, MOD, RATE, GAIN };
enum { ROOM, PLATE, HALL, EIGHTIES };
#define SCALE (160.0f / 147.0f)  /* samples at 48 kHz per original sample */
#define FRAMES 32

static inline float clip(float x)
{
    return x > 1.f ? 1.f : x < -1.f ? -1.f : x;
}

static inline float value(int32_t v)
{
    return v < 0 ? 0.f : v >= 127 * 256 ? 127.f : (float)v * (1.f / 256.f);
}

static inline float wide(float x)
{
    return x * (1.f / 256.f) + (x > 64.f ? (x - 64.f) * (1.f / 128.f) : 0.f);
}

/* Bipolar parabolic LFO, wrapping at +/-1. This is audio modulation,
 * independent of the sequencer, as are the gate times in milliseconds. */
static inline float wave(float *phase, float inc)
{
    float x = *phase + inc;
    if (x >= 1.f) x -= 2.f;
    *phase = x;
    return (4.f * x) * (x < 0.f ? 1.f + x : 1.f - x);
}

/* The ten slice lengths are 119,171,254,420,1567,1933,3236,1814,1577,
 * 4536, including a separate guard sample after each. Every write and
 * its taps advance together, so wrapping needs just one addition. */
static inline int cell(int pos, int offset)
{
    int i = pos - offset;
    return i < 0 ? i + VR_RING : i;
}

static inline float tap(struct fx_verberation *s, int start, int delay)
{
    if (s->age < delay) return 0.f;
    return s->tank[cell(s->pos, start + delay)];
}

static inline float linear(struct fx_verberation *s, int start, float delay)
{
    int n = (int)delay;
    float a = tap(s, start, n);
    return a + (tap(s, start, n + 1) - a) * (delay - (float)n);
}

static inline float diffuse(struct fx_verberation *s, int start, int delay, float x, float k)
{
    float z = tap(s, start, delay);
    float v = clip(x + k * z);
    s->tank[cell(s->pos, start)] = v;
    return z - k * v;
}

static inline float damp(float x, float *lo, float *hi, float lp, float hp)
{
    *lo += lp * (x - *lo);
    float d = *lo - *hi;
    *hi += hp * d;
    return d - hp * d;
}

static void empty(struct fx_verberation *s)
{
    /* Invalidate the history in constant time instead of clearing a
     * large buffer during a kit change or within an audio interrupt. */
    s->age = 0;
    s->low1 = s->low2 = s->high1 = s->high2 = 0.f;
}

void fx_verberation_init(struct fx_verberation *s, const int32_t *p)
{
    empty(s);
    s->pos = s->pre_pos = s->hold = 0;
    s->phase1 = s->phase2 = s->envelope = 0.f;
    s->gate = p[GATE] <= 0 ? 1.f : 0.f;
    for (int i = 0; i < 12; ++i) s->knob[i] = value(p[i]);
}

void fx_verberation(float *bus, struct fx_verberation *s, const int32_t *p)
{
    float *v = s->knob;
    float mix = v[MIX];
    for (int i = 0; i < 12; ++i) {
        float target = value(p[i]);
        /* The original approaches by 1/16 every 16 samples at 44.1 kHz. */
        float delta = target - v[i];
        v[i] = (delta > -0.001f && delta < 0.001f) ? target : v[i] + 0.11182771f * delta;
    }
    const int mode = (int)value(p[TYPE]) >> 5;
    const int gate = (int)value(p[GATE]);
    const int hold = (int)((2048.f + 256.f * (float)gate) * SCALE + 0.5f);
    const float gain = v[GAIN] * (1.f / 1024.f);
    const float feedback = 0.35f + v[TIME] * (0.63f / 128.f);
    const float k = v[DIFF] * (0.8f / 128.f);
    const float lp = 0.05f + v[LP] * (0.95f / 128.f);
    const float hp = v[HP] * v[HP] * (0.144727f / (128.f * 128.f * SCALE));
    const float size = 1.f - (127.f - v[SIZE]) * (0.8f / 127.f);
    const int pd = (int)(v[PRE] * (24.f * SCALE) + 0.5f);
    const float rate = wide(v[RATE]) * (FRAMES / (8388608.f * SCALE));
    const float smear = (40.f + 30.f * wave(&s->phase1, 760.f * rate)) * SCALE;
    const float swing = wave(&s->phase2, 456.f * rate);
    const float depth = 388.f * SCALE * size * wide(v[MOD]);
    /* Keep PRE's reduction of the long line at large sizes. PRE has
     * separate storage so a moving read never crosses into feedback. */
    float last = 4536.f * size;
    if (pd && last > 4536.f - (float)pd - 2.f) last = 4536.f - (float)pd - 2.f;
    const float long_tap = last - 2.f - depth * (1.f - swing);
    const float other = 3236.f * size - 2.f - (mode == HALL ? depth * (1.f + swing) : 0.f);
    const int a = (int)(1567.f * size) - 1, b = (int)(1933.f * size) - 1;
    const int c = (int)(1814.f * size) - 1, d = (int)(1577.f * size) - 1;
    const float step = (v[MIX] - mix) * (1.f / FRAMES);

    for (int i = 0; i < FRAMES; ++i) {
        float left = bus[i], right = bus[i + FRAMES];
        float x = (left + right) * 0.5f;
        float level = x < 0.f ? -x : x;
        float prev = s->envelope * 0.99820542f;
        s->envelope = level > prev ? level : prev;
        if (s->hold > 0) --s->hold;
        if (gate && level > 0.0078125f + (mode == EIGHTIES ? 2.f * prev : 0.f))
            s->hold = hold;
        if (!gate || s->hold) {
            s->gate += (1.f - s->gate) * 0.0287478f;
        } else if (s->gate > 0.f) {
            s->gate *= 0.99955138f;
            if (s->gate < 0.00048828125f) {
                s->gate = 0.f;
                empty(s);
            }
        }
        s->predelay[s->pre_pos] = x;
        int ip = s->pre_pos - pd;
        if (ip < 0) ip += VR_PRE;
        x = s->age >= pd ? s->predelay[ip] * gain : 0.f;
        if (++s->pre_pos == VR_PRE) s->pre_pos = 0;

        /* Only the first line gets the smear write. The unipolar read
         * stays inside that line even with TIME and MOD fully open. */
        s->tank[cell(s->pos, 109)] = linear(s, 0, smear);
        x = diffuse(s, 0, 118, x, k);
        x = diffuse(s, 120, 170, x, k);
        x = diffuse(s, 292, 253, x, k);
        x = diffuse(s, 547, 419, x, k);
        float l = damp(x + feedback * linear(s, 11100, long_tap), &s->low1, &s->high1, lp, hp);
        l = diffuse(s, 968, a, l, -k);
        l = diffuse(s, 2536, b, l, k);
        s->tank[cell(s->pos, 4470)] = clip(l);
        float r = damp(x + feedback * linear(s, 4470, other), &s->low2, &s->high2, lp, hp);
        r = diffuse(s, 7707, c, r, k);
        r = diffuse(s, 9522, d, r, -k);
        s->tank[cell(s->pos, 11100)] = clip(r);
        if (++s->pos == VR_RING) s->pos = 0;
        if (s->age < VR_RING) ++s->age;

        float early = mode == ROOM ? 1.25f * x : 0.f;
        mix += step;
        if (mix > 0.f) {
            float wet = (mix < 64.f ? mix * (1.f / 64.f) : 1.f) * (8.f * s->gate);
            float dry = mix <= 64.f ? 1.f : (127.f - mix) * (1.f / 63.f);
            bus[i] = clip(left * dry + wet * clip(2.f * (l + early)));
            bus[i + FRAMES] = clip(right * dry + wet * clip(2.f * (r - early)));
        }
    }
}
