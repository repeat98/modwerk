/* SPDX-License-Identifier: MIT */
/* One effect through the dispatcher's calls (init(state, params), process(bus, state, params)), built twice by
 * sdk/tests/test_effects.py: for the host with cc and for the sound chip with the vendored selcc, run under selsim.
 * Both must print the same lines. The file is included by a per-effect unit that defines:
 *   FX_ENTRY, FX_INIT      the C entries the dispatcher calls (the glue's for an "api": "set" effect)
 *   FX_STATE_BYTES         the state block
 *   FX_INITIALS            the twelve knobs' initial values from effect.json, as { ... }
 * Every input is made with integer arithmetic and exact float scaling, so it is the same on both. Each scenario prints
 * an FNV-1a hash of the output bits, the count of non-finite outputs and the count of non-zero outputs in the last
 * block. The output goes through putchar (the host's, or sdk/effects/tests/selsim_putchar.c on selsim). */
#include <stdint.h>

int putchar(int c);

#define BLOCK 32
#define WORDS 16
#define VALUES 12

typedef void (*fx_process)(float *bus, void *state, const int32_t *params);
typedef void (*fx_start)(void *state, const int32_t *params);

static uint32_t state[(FX_STATE_BYTES + 3) / 4 + 1];
static float bus[2 * BLOCK];
static int32_t params[WORDS];
static uint32_t seed = 1u;
static const int initials[VALUES] = FX_INITIALS;

static void put_text(const char *s)
{
    while (*s)
        putchar(*s++);
}

static void put_hex(uint32_t v)
{
    for (int shift = 28; shift >= 0; shift -= 4)
        putchar("0123456789abcdef"[(v >> shift) & 15u]);
}

static uint32_t bits(float f)
{
    union { float f; uint32_t u; } x;
    x.f = f;
    return x.u;
}

/* Noise in [-level, level): a 24-bit integer scaled by a power of two, exact on both. */
static float noise(float level)
{
    seed = seed * 1664525u + 1013904223u;
    return (float)((int32_t)seed >> 8) * 1.1920928955078125e-7f /* 2^-23 */ * level;
}

struct tally { uint32_t hash, nonfinite, tail; };

static void block(struct tally *t, float level)
{
    for (int i = 0; i < 2 * BLOCK; ++i)
        bus[i] = level ? noise(level) : 0.0f;
    ((fx_process)FX_ENTRY)(bus, state, params);
    t->tail = 0;
    for (int i = 0; i < 2 * BLOCK; ++i) {
        const uint32_t u = bits(bus[i]);
        for (int k = 0; k < 4; ++k)
            t->hash = (t->hash ^ ((u >> (8 * k)) & 0xffu)) * 16777619u;
        if ((u & 0x7f800000u) == 0x7f800000u)
            t->nonfinite++;
        if (u & 0x7fffffffu)
            t->tail++;
    }
}

static void report(const char *name, const struct tally *t)
{
    put_text(name);
    put_text(" hash=");
    put_hex(t->hash);
    put_text(" nonfinite=");
    put_hex(t->nonfinite);
    put_text(" tail=");
    put_hex(t->tail);
    putchar('\n');
}

static void set_all(int value, int fraction)
{
    for (int i = 0; i < WORDS; ++i)
        params[i] = i < VALUES ? (int32_t)((value << 8) | fraction) : 0;
}

static uint32_t fill = 0xa5a5a5a5u;

static void start(void)
{
    /* The dispatcher's state is whatever the memory held, or another effect's state (effects share blocks): an init must
     * not read it. The "refilled" scenario repeats "initials" over a quiet NaN in every word and must print the same. */
    for (unsigned int i = 0; i < sizeof state / sizeof state[0]; ++i)
        state[i] = fill;
    seed = 1u;
    ((fx_start)FX_INIT)(state, params);
}

/* Steady knobs: loud noise, quiet noise, then silence. */
static void steady(const char *name)
{
    struct tally t = { 2166136261u, 0, 0 };
    start();
    for (int b = 0; b < 32; ++b)
        block(&t, 1.0f);
    for (int b = 0; b < 16; ++b)
        block(&t, 0.0078125f);
    for (int b = 0; b < 48; ++b)
        block(&t, 0.0f);
    report(name, &t);
}

int main(void)
{
    for (int i = 0; i < WORDS; ++i)
        params[i] = i < VALUES ? initials[i] << 8 : 0;
    steady("initials");
    fill = 0x7fc00000u;
    steady("refilled");
    fill = 0xa5a5a5a5u;
    set_all(0, 0);
    steady("zero");
    set_all(127, 0);
    steady("full");

    /* Every knob moving each block, with an LFO's fraction bits, over the whole range; then a re-init mid-run. */
    struct tally t = { 2166136261u, 0, 0 };
    set_all(64, 0);
    start();
    for (int b = 0; b < 96; ++b) {
        for (int i = 0; i < VALUES; ++i)
            params[i] = (int32_t)((((b * 7 + i * 13) & 127) << 8) | ((b * 37 + i) & 255));
        if (b == 64) {
            for (int i = 0; i < VALUES; ++i)
                params[i] = initials[i] << 8;
            ((fx_start)FX_INIT)(state, params);
        }
        block(&t, b < 80 ? 0.5f : 0.0f);
    }
    report("moving", &t);

    /* The timing record (sdk/effects/include/fx_time.h): every knob at 127 (a tempo-synced sweep at its shortest note
     * value), at 90 and 174 BPM, each at 1X and at another track speed (2X, 1/2X), as the base writes slots 12 and 13;
     * then one run whose record changes while it plays and finally vanishes (an older base: the fallback). An effect
     * that does not act in time ignores the two slots. */
    static const int32_t TIMES[4][2] = {
        { 90 * 120 | 1 << 16 | 3 << 17, 8000 },         /* 90 BPM, 1X: 86,400,000 / 10,800 */
        { 90 * 120 | 1 << 16 | 3 << 17, 4000 },         /* 90 BPM, 2X: three pulses a step against six */
        { 174 * 120 | 1 << 16 | 3 << 17, 4137 },        /* 174 BPM, 1X: 86,400,000 / 20,880, rounded down */
        { 174 * 120 | 1 << 16 | 3 << 17, 8274 },        /* 174 BPM, 1/2X: twelve pulses a step */
    };
    static const char *const TIME_NAMES[4] = { "time-90-1x", "time-90-2x", "time-174-1x", "time-174-half" };
    for (int k = 0; k < 4; ++k) {
        struct tally tt = { 2166136261u, 0, 0 };
        set_all(127, 0);
        params[12] = TIMES[k][0];
        params[13] = TIMES[k][1];
        start();
        for (int b = 0; b < 48; ++b)
            block(&tt, 0.5f);
        report(TIME_NAMES[k], &tt);
    }
    struct tally tc = { 2166136261u, 0, 0 };
    set_all(127, 0);
    params[12] = TIMES[0][0];
    params[13] = TIMES[0][1];
    start();
    for (int b = 0; b < 96; ++b) {
        if (b == 32) {
            params[12] = TIMES[3][0];
            params[13] = TIMES[3][1] | 5 << 24;          /* a NOTE count beside the step changes nothing here */
        }
        if (b == 64)
            params[12] = params[13] = 0;
        block(&tc, 0.5f);
    }
    report("time-change", &tc);
    put_text("done\n");
    return 0;
}
