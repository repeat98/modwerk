/* SPDX-License-Identifier: MIT */
/* A demo of sdk/effects/include/fx_buffers.h, and its test (sdk/tests/test_effects.py runs it on the host and under
 * selsim): an echo whose line is a declared buffer, as an effect.json would declare it
 *   "buffers": [ { "name": "line", "bytes": 1048576, "per": "track", "memory": "ddr" } ]
 * and the build would compile it with -DFX_BUFFERS=1 -DFX_BUF_LINE=0. Not an effect of the base: no folder, no record.
 *
 * The state block is laid out as the dispatcher lays it out: the buffers' addresses just below the state. The test
 * fills the line with rubbish first (nothing clears a buffer) and checks that none of it is ever heard:
 *   - write before read: the echo reads only what it has written since init (fx_fill_mark, fx_fill_ready);
 *   - clear in slices: fx_fill_clear clears DEMO_SLICE bytes a call and says when the line is clear;
 *   - a 0 address (no buffer) passes the input through;
 *   - buffer k's address is the k + 1-th word below the state.
 * It prints "ok" when every check holds, else the failed lines. With FX_BUFFER_DEMO_EFFECT_ONLY it is the effect
 * alone, in the dispatcher's calls ("api": "params"), for insert_vectors.c (test_effects.py). */
#include <stdint.h>
#include "fx_buffers.h"

int putchar(int c);

#ifndef FX_BUF_LINE
#define FX_BUFFERS 2
#define FX_BUF_LINE 0
#define FX_BUF_SPARE 1
#endif
#ifndef DEMO_BYTES
#define DEMO_BYTES 16384u                       /* the line: 1 MiB on the host (test_effects.py), less under selsim */
#endif
#define FX_LINE_BYTES DEMO_BYTES
#define DEMO_FRAMES (DEMO_BYTES / 8u)           /* stereo frames of two floats */
#define DEMO_SLICE 4096u                        /* bytes cleared a block */
#define BLOCK 32

struct fx_buffer_demo {
    struct fx_fill fill;
    uint32_t at, delay;
};

/* The delay: 100 frames plus knob A's value. */
void fx_buffer_demo_init(struct fx_buffer_demo *s, const int32_t *params)
{
    s->fill.done = 0;
    s->at = 0;
    s->delay = 100u + (uint32_t)(params[0] >> 8 & 127);
}

/* The echo: the line's address read once a block; the input plus what went in delay frames ago, silence before. */
void fx_buffer_demo(float *bus, struct fx_buffer_demo *s, const int32_t *params)
{
    (void)params;
    float *line = (float *)fx_buffer(s, FX_BUF_LINE);
    if (!line)
        return;
    for (int i = 0; i < BLOCK; ++i) {
        const uint32_t from = (s->at + DEMO_FRAMES - s->delay) % DEMO_FRAMES;
        float l = 0.0f, r = 0.0f;
        if (fx_fill_ready(&s->fill, 8u * from, 8u))
            l = line[2 * from], r = line[2 * from + 1];
        line[2 * s->at] = bus[i];
        line[2 * s->at + 1] = bus[BLOCK + i];
        fx_fill_mark(&s->fill, 8u * (s->at + 1u));
        bus[i] += l;
        bus[BLOCK + i] += r;
        s->at = (s->at + 1u) % DEMO_FRAMES;
    }
}

#ifndef FX_BUFFER_DEMO_EFFECT_ONLY
/* ---- the test ---- */

static void say(const char *text)
{
    while (*text)
        putchar(*text++);
}
static int failed;
static void check(int ok, int line)
{
    if (ok)
        return;
    say("failed at line ");
    char digits[8];
    int n = 0;
    do digits[n++] = (char)('0' + line % 10), line /= 10; while (line);
    while (n)
        putchar(digits[--n]);
    putchar('\n');
    failed = 1;
}
#define CHECK(c) check((c) != 0, __LINE__)

/* The block as the dispatcher lays it out: the addresses (two of them, 8 bytes on the sound chip), then the state. */
static struct {
    void *address[FX_BUFFERS];
    struct fx_buffer_demo s;
} block;
static uint32_t line_words[DEMO_BYTES / 4u];
static uint32_t spare_words[16];

static void rubbish(void)
{
    for (uint32_t k = 0; k < DEMO_BYTES / 4u; ++k)
        line_words[k] = 0x7fc00000u | (k * 2654435761u >> 9); /* NaNs, as a stale buffer may hold anything */
}
static int is_rubbish(uint32_t word) { return (word & 0x7fc00000u) == 0x7fc00000u; }

int main(void)
{
    float bus[2 * BLOCK];
    struct fx_buffer_demo *s = &block.s;
    static const int32_t params[16];                 /* knob A at 0: a delay of 100 frames */

    /* The header: buffer k's address the k + 1-th word below the state. */
    block.address[FX_BUFFERS - 1 - FX_BUF_LINE] = line_words;
    block.address[FX_BUFFERS - 1 - FX_BUF_SPARE] = spare_words;
    CHECK(fx_buffer(s, FX_BUF_LINE) == (void *)line_words && fx_buffer(s, FX_BUF_SPARE) == (void *)spare_words);

    /* Write before read: an impulse comes back after the delay, and the rubbish never; past the line's end it wraps
     * onto what it wrote, so the impulse comes back once more a line later. */
    rubbish();
    const uint32_t delay = 100u;
    fx_buffer_demo_init(s, params);
    uint32_t heard = 0, frame = 0, echoes = 0;
    for (uint32_t b = 0; b < DEMO_FRAMES / BLOCK + 8u; ++b) {
        for (int i = 0; i < 2 * BLOCK; ++i)
            bus[i] = 0.0f;
        if (b == 0)
            bus[0] = 1.0f, bus[BLOCK] = -0.5f;
        fx_buffer_demo(bus, s, params);
        for (int i = 0; i < BLOCK; ++i, ++frame) {
            CHECK(bus[i] == bus[i] && bus[BLOCK + i] == bus[BLOCK + i]); /* never a NaN from the line */
            if (bus[i] != 0.0f) {
                heard |= frame == 0 ? 1u : frame == delay ? 2u : 4u;
                if (frame == delay)
                    CHECK(bus[i] == 1.0f && bus[BLOCK + i] == -0.5f);
                ++echoes;
            }
        }
    }
    CHECK(heard == 3u && echoes == 2u);           /* the delay line never fed back: one echo, nothing else */
    CHECK(s->fill.done == DEMO_BYTES);

    /* Clear in slices: DEMO_SLICE bytes a call, done after the last; then nothing more is touched. */
    rubbish();
    struct fx_fill fill = { 0 };
    uint32_t calls = 0;
    while (!fx_fill_clear(&fill, line_words, DEMO_BYTES, DEMO_SLICE)) {
        ++calls;
        CHECK(fill.done == calls * DEMO_SLICE);
        CHECK(line_words[fill.done / 4u - 1u] == 0 && is_rubbish(line_words[fill.done / 4u]));
    }
    CHECK(calls + 1u == DEMO_BYTES / DEMO_SLICE);
    int clear = 1;
    for (uint32_t k = 0; k < DEMO_BYTES / 4u; ++k)
        clear &= line_words[k] == 0;
    CHECK(clear);
    line_words[0] = 0x12345678u;
    CHECK(fx_fill_clear(&fill, line_words, DEMO_BYTES, DEMO_SLICE) && line_words[0] == 0x12345678u);
    /* A size that is not a whole number of slices: the last slice is the rest. */
    struct fx_fill odd = { 0 };
    while (!fx_fill_clear(&odd, spare_words, sizeof spare_words - 4u, 24u))
        ;
    CHECK(odd.done == sizeof spare_words - 4u);

    /* No buffer: the input goes through. */
    block.address[FX_BUFFERS - 1 - FX_BUF_LINE] = 0;
    fx_buffer_demo_init(s, params);
    for (int i = 0; i < 2 * BLOCK; ++i)
        bus[i] = (float)i;
    fx_buffer_demo(bus, s, params);
    for (int i = 0; i < 2 * BLOCK; ++i)
        CHECK(bus[i] == (float)i);

    if (!failed)
        say("ok\n");
    return failed;
}
#endif
