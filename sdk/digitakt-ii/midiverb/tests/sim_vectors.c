/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* The port's vectors, the same program on the host (gcc) and under selsim: each case runs fx_midiverb on made-up
 * audio and prints a line with the FNV-1a hash of every output word (the floats' bits), which tests/host_test.py
 * checks against tests/mv48.py (the module's verify.py model) and tests/sel_vectors.py against the host's lines.
 * Under selsim (-DSEL_CLK) each line also carries the dearest single call's cycles and the sum of all calls'
 * (EMUCLK around every call, less the reads' own cycles).
 *
 *   -DSET=0  every program G0..G1-1 picked by PROG and BANK, LEVL 127, MIX 127 (verify.py --all's knobs), BLOCKS
 *            calls: the quiet start, then noise bursts; 1,024 calls wrap the ring once
 *   -DSET=1  every program, LEVL and MIX moving every call with fraction bits (an LFO on them), MIX through 0
 *   -DSET=2  one instance through a sequence of program switches across the banks (every 60 calls, from an LCG),
 *            tail kills (row slot FX_MIDIVERB_TEST_KILL_SLOT) and MIX changes, G0..G1-1 switches
 *   -DSET=3  the table: every program unpacked, hashed (the words, as tests/gen_tables.py decoded them)
 * The input is 24-bit words as floats (k / 2^23), so the output is the model's word exactly. */
#include <stdint.h>
#include "fx_midiverb.h"
#include "fx_midiverb_tables.h"

#ifndef SET
#define SET 0
#endif
#ifndef G0
#define G0 0
#endif
#ifndef G1
#define G1 MV_PROGRAMS
#endif
#ifndef BLOCKS
#define BLOCKS 1024
#endif
#define N FX_MIDIVERB_FRAMES

int putchar(int c);

#pragma section("seg_l1_bss")
static struct fx_midiverb st;
static float bus[2 * N];
static int32_t row[16];

static void put_text(const char *t)
{
    while (*t)
        putchar(*t++);
}

static void put_dec(uint32_t v)
{
    char d[12];
    int n = 0;
    do {
        d[n++] = (char)('0' + v % 10u);
        v /= 10u;
    } while (v);
    while (n)
        putchar(d[--n]);
}

static void put_hex(uint32_t v)
{
    for (int i = 7; i >= 0; --i)
        putchar("0123456789abcdef"[(v >> (4 * i)) & 15u]);
}

#ifdef SEL_CLK
static inline uint32_t clk(void)
{
    uint32_t c;
    asm volatile("%0 = EMUCLK" : "=r"(c));
    return c;
}
#endif

static uint32_t lcg(uint32_t *x)
{
    *x = *x * 1664525u + 1013904223u;
    return *x;
}

static uint32_t fnv(uint32_t h, uint32_t w)
{
    for (int b = 0; b < 4; ++b)
        h = (h ^ ((w >> (8 * b)) & 0xffu)) * 0x01000193u;
    return h;
}

static uint32_t bits(float f)
{
    union {
        float f;
        uint32_t u;
    } v;
    v.f = f;
    return v.u;
}

/* tests/mv48.py param_for: PROG and BANK words that pick program g (the first value of its bank, the zone's lowest value). */
static void pick(int32_t g)
{
    for (int b = 0; b < 3; ++b)
        for (int v = 0; v < MV_VALUES; ++v)
            if (mv_value[b][v] == g) {
                row[0] = ((v * 128 + MV_VALUES - 1) / MV_VALUES) << 8; /* the zone's lowest value */
                row[3] = ((b * 128 + 2) / 3) << 8;
                return;
            }
}

/* The input at sample i (tests/host_test.py signal): noise bursts, 2,400 samples on, 2,400 off, L and R apart. */
static void fill(uint32_t *sl, uint32_t *sr, int32_t block)
{
    for (int n = 0; n < N; ++n) {
        const int32_t i = block * N + n;
        const int on = (i % 4800) < 2400;
        const int32_t l = (int32_t)lcg(sl) >> 9, r = (int32_t)lcg(sr) >> 10;
        bus[n] = on ? (float)l * (1.0f / 8388608.0f) : 0.0f;
        bus[N + n] = on ? (float)r * (1.0f / 8388608.0f) : 0.0f;
    }
}

static uint32_t worst, total, cal;

static void call(void)
{
#ifdef SEL_CLK
    const uint32_t t0 = clk();
    fx_midiverb(bus, &st, row);
    const uint32_t c = clk() - t0 - cal;
    worst = c > worst ? c : worst;
    total += c;
#ifdef DETAIL
    put_dec(c); putchar(' ');
#endif
#else
    fx_midiverb(bus, &st, row);
#endif
}

static void line(const char *what, int32_t g, uint32_t h)
{
    put_text(what);
    putchar(' ');
    put_dec((uint32_t)g);
    putchar(' ');
    put_hex(h);
    putchar(' ');
    put_dec(worst);
    putchar(' ');
    put_dec(total);
    putchar('\n');
}

int main(void)
{
#ifdef SEL_CLK
    cal = 0xffffffffu;
    for (int i = 0; i < 16; ++i) {
        const uint32_t a = clk(), b = clk();
        cal = b - a < cal ? b - a : cal;
    }
#endif
    for (int i = 0; i < FX_MIDIVERB_RING_WORDS; ++i) /* a ring as another effect may leave it: never read unwritten */
        st.ring[i] = (fx_midiverb_cell)(int16_t)(0x5a5a + 77 * i);
#if SET == 3
    for (int32_t g = G0; g < G1; ++g) {
        uint32_t h = 0x811c9dc5u;
        for (int i = 0; i < 16; ++i)
            row[i] = 0;
        pick(g);
        fx_midiverb_init(&st, row);
        fx_midiverb(bus, &st, row); /* the first call loads it */
        h = fnv(h, (uint32_t)st.in); /* the module's words from 1 on: the input's offset, the units, the LFO block */
        for (int i = 0; i < st.nu; ++i)
            h = fnv(h, (uint32_t)st.u[i]);
        if (st.lfo_id != MV_NO_LFO)
            for (int i = 0; i < MV_LFO_WORDS; ++i)
                h = fnv(h, mv_lfo[st.lfo_id][i]);
        worst = total = 0;
        line("table", g, h);
    }
#elif SET == 0 || SET == 1
    for (int32_t g = G0; g < G1; ++g) {
        uint32_t h = 0x811c9dc5u, sl = 1u + (uint32_t)g, sr = 7777u + (uint32_t)g, kn = 99u + (uint32_t)g;
        for (int i = 0; i < 16; ++i)
            row[i] = 0;
        pick(g);
        row[1] = 127 << 8, row[5] = 127 << 8;
        fx_midiverb_init(&st, row);
        worst = total = 0;
        for (int32_t b = 0; b < BLOCKS; ++b) {
            fill(&sl, &sr, b);
#if SET == 1
            /* LEVL 16..127 and MIX 0..127 moving with fractions; every 8th call a whole value, MIX 0 every 64th */
            const uint32_t k = lcg(&kn);
            row[1] = (int32_t)(16 * 256 + (k >> 8) % (112 * 256));
            row[5] = (b & 63) == 5 ? 0 : (b & 7) == 0 ? (int32_t)(((k >> 3) & 127) << 8) : (int32_t)((k >> 17) % (128 * 256));
#endif
            call();
            for (int i = 0; i < 2 * N; ++i)
                h = fnv(h, bits(bus[i]));
        }
        line(SET == 0 ? "prog" : "move", g, h);
    }
#elif SET == 2
    {
        uint32_t h = 0x811c9dc5u, sl = 5u, sr = 6u, x = 12345u;
        for (int i = 0; i < 16; ++i)
            row[i] = 0;
        row[1] = 64 << 8, row[5] = 90 << 8;
        pick(0);
        fx_midiverb_init(&st, row);
        worst = total = 0;
        int32_t b = 0;
        for (int32_t sw = 0; sw < G1; ++sw) {
            const uint32_t r = lcg(&x);
            if (sw >= G0) {
                pick((int32_t)((r >> 8) % MV_PROGRAMS));
                row[5] = (r & 3u) == 0 ? 127 << 8 : (r & 3u) == 1 ? (int32_t)((r >> 4) & 0x7fff) : 90 << 8;
            }
            for (int32_t c = 0; c < 60; ++c, ++b) {
#ifdef FX_MIDIVERB_TEST_KILL_SLOT
                row[FX_MIDIVERB_TEST_KILL_SLOT] = ((r >> 16) & 7u) == 0 && c >= 50 && c < 56; /* a kill now and then */
#endif
                fill(&sl, &sr, b);
                call();
                if (sw >= G0)
                    for (int i = 0; i < 2 * N; ++i)
                        h = fnv(h, bits(bus[i]));
            }
        }
        line("switch", G1, h);
    }
#endif
    return 0;
}
