/* SPDX-License-Identifier: MIT */
/* One effect through the dispatcher's calls (init(state, params), process(bus, state, params)), built twice by
 * sdk/tests/test_effects.py: for the host with cc and for the sound chip with the vendored selcc, run under selsim.
 * Both must print the same lines. The file is included by a per-effect unit that defines:
 *   FX_ENTRY, FX_INIT      the C entries the dispatcher calls (the glue's for an "api": "set" effect)
 *   FX_STATE_BYTES         the state block
 *   FX_INITIALS            the twelve knobs' initial values from effect.json, as { ... }
 * and for an effect with buffers (sdk/effects/include/fx_buffers.h) FX_BUFFERS (on the command line, as the build
 * passes it), FX_BUFFER_BYTES as { ... } and FX_BUFFER_POOL, their sum: the buffers' addresses then sit below the
 * state as the dispatcher writes them, and the buffers hold the same rubbish as the state before every init.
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

#ifdef FX_BUFFERS
static const uint32_t buffer_bytes[FX_BUFFERS] = FX_BUFFER_BYTES;
static uint32_t pool[FX_BUFFER_POOL / 4];
static struct {
    void *address[FX_BUFFERS];                  /* buffer k's address in address[FX_BUFFERS - 1 - k] */
    uint32_t words[(FX_STATE_BYTES + 3) / 4 + 1];
} block_with_header;
#define state block_with_header.words
#else
static uint32_t state[(FX_STATE_BYTES + 3) / 4 + 1];
#endif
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
#ifdef FX_BUFFERS
    /* Nothing clears a buffer either: an effect writes before it reads, or clears in slices (fx_buffers.h). */
    for (unsigned int k = 0, at = 0; k < FX_BUFFERS; at += buffer_bytes[k] / 4u, ++k)
        block_with_header.address[FX_BUFFERS - 1 - k] = &pool[at];
    for (unsigned int i = 0; i < sizeof pool / sizeof pool[0]; ++i)
        pool[i] = fill;
#endif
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
    put_text("done\n");
    return 0;
}
