/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* fx_scat_johnson on procedural cases, in selsim (test_main, under xtest's main) and on the host (-DHOST_MAIN): both
 * builds must print the same lines (sel.sh compares them). Every input is integer arithmetic scaled by a power of two,
 * so it is the same on both. Each block prints an FNV-1a hash of its 64 output words; the first and last block of
 * each case print every word. The rings are this harness's (fx_scat_ring_of), in L2 under selsim: two of
 * FX_SCAT_RING_LEN floats (192,384 bytes each at the default 1 s), for the case with two interleaved instances.
 * No printf: only putchar (xtest's under selache-up; sdk/effects/tests/selsim_putchar.c with -DOWN_MAIN in the repo's
 * harness, where main is this file's). */
#include <stdint.h>
#include "fx_scat_johnson.h"
#include "fx_scat_buffers.h"
#include "fx_time.h"

#define FR FX_SCAT_JOHNSON_FRAMES

#pragma section("seg_l2_bss")
float sj_ring_a[FX_SCAT_RING_LEN];
#pragma section("seg_l2_bss")
float sj_ring_b[FX_SCAT_RING_LEN];
struct fx_scat_johnson sj_st_a, sj_st_b;
static union { float f[2 * FR]; uint32_t u[2 * FR]; } bus;
static int32_t prow[16];
static uint32_t seed = 1u;
static uint32_t all = 2166136261u;
static int ring_a_mode; /* instance a's ring: 0 its own, 1 none, 2 moved (to sj_ring_b) */

float *fx_scat_ring_of(void *state)
{
    if (state == (void *)&sj_st_a)
        return ring_a_mode == 1 ? 0 : ring_a_mode == 2 ? sj_ring_b : sj_ring_a;
    return state == (void *)&sj_st_b ? sj_ring_b : 0;
}

int putchar(int c);

static void put_text(const char *s)
{
    while (*s)
        putchar(*s++);
}

static void put_dec(int v)
{
    char d[12];
    int n = 0;
    do {
        d[n++] = (char)('0' + v % 10);
        v /= 10;
    } while (v);
    while (n)
        putchar(d[--n]);
}

static void hex(uint32_t w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4)
        putchar(D[(w >> s) & 15u]);
}

static float noise(int32_t level_shift)
{
    seed = seed * 1664525u + 1013904223u;
    return (float)((int32_t)seed >> level_shift) * 4.656612873077393e-10f; /* 2^-31 */
}

/* The Octatrack-style knob values (stepped ones as indexes) as row words. */
static const int counts[12] = { 128, 128, 6, 8, 128, 128, 3, 128, 128, 128, 128, 128 };
static void knobs(const int *v)
{
    for (int i = 0; i < 12; ++i) {
        int x = v[i];
        if (counts[i] < 128)
            x = (x * 128 + counts[i] - 1) / counts[i];
        prow[i] = x << 8;
    }
}

static const int DEFAULTS[12] = { 0, 32, 3, 0, 127, 127, 0, 32, 64, 0, 64, 0 };
static const int DEAREST[12] = { 0, 127, 0, 7, 127, 127, 1, 127, 127, 127, 0, 127 };
static const int DENSE[12] = { 0, 110, 1, 2, 127, 127, 1, 64, 100, 60, 20, 90 };
static const int SWAPPY[12] = { 3, 127, 4, 7, 127, 127, 1, 0, 64, 0, 64, 127 };

static void timing(uint32_t tempo120, uint32_t step, uint32_t playing, uint32_t plays, uint32_t notes)
{
    prow[12] = (int32_t)fx_time_clock(tempo120, playing, plays);
    prow[13] = (int32_t)fx_time_step(step, notes);
}

static void emit(int b, int last)
{
    uint32_t h = 2166136261u;
    for (int i = 0; i < 2 * FR; ++i) {
        if ((bus.u[i] & 0x7f800000u) == 0x7f800000u && (bus.u[i] & 0x007fffffu))
            bus.u[i] = 0x7fc00000u; /* a NaN's payload is the chip's own */
        h = (h ^ bus.u[i]) * 16777619u;
        all = (all ^ bus.u[i]) * 16777619u;
    }
    hex(h);
    putchar(b % 8 == 7 ? '\n' : ' ');
    if (b == 0 || last) {
        putchar('\n');
        for (int i = 0; i < 2 * FR; ++i) {
            hex(bus.u[i]);
            putchar(i % 8 == 7 ? '\n' : ' ');
        }
    }
}

/* One case: nb blocks of the instance s; hit_every: a NOTE count step every that many samples (0: none). */
struct plan {
    const int *knobs;
    uint32_t tempo120, step;
    int32_t hit_every, nb;
    int32_t stop_from, stop_to, play_at; /* the transport: stopped in [from, to), a PLAY count at play_at */
    int32_t moving, reinit_at, quiet_from, bad_words, nan_ring, tempo0_from, tempo0_to;
    int32_t level;                       /* noise level shift: 1 is about full scale */
    /* things going away mid-run (the fade): no row in [null_from, null_to), no ring in [off_from, off_to), the ring
     * moved from move_at on (0: never) */
    int32_t null_from, null_to, off_from, off_to, move_at;
};

static void fill_nan(float *r)
{
    union { float f; uint32_t u; } n;
    n.u = 0x7fc00000u;
    for (int i = 0; i < FX_SCAT_RING_LEN; ++i)
        r[i] = n.f;
}

static void run_case(int c, const struct plan *p)
{
    uint32_t notes = 0, plays = 0;
    put_text("case ");
    put_dec(c);
    putchar('\n');
    knobs(p->knobs);
    timing(p->tempo120, p->step, 1, 0, 0);
    if (p->nan_ring)
        fill_nan(sj_ring_a);
    fx_scat_johnson_init(&sj_st_a, prow);
    for (int b = 0; b < p->nb; ++b) {
        if (p->moving)
            for (int i = 0; i < 12; ++i)
                prow[i] = (int32_t)((((b * 7 + i * 13) & 127) << 8) | ((b * 37 + i) & 255));
        if (p->hit_every && (b * FR) % p->hit_every < FR)
            notes++;
        if (b == p->play_at)
            plays++;
        const uint32_t playing = !(b >= p->stop_from && b < p->stop_to);
        const uint32_t tempo = (b >= p->tempo0_from && b < p->tempo0_to) ? 0 : p->tempo120;
        timing(tempo, p->step, playing, plays, notes);
        if (b == p->reinit_at)
            fx_scat_johnson_init(&sj_st_a, prow);
        ring_a_mode = (b >= p->off_from && b < p->off_to) ? 1 : (p->move_at > 0 && b >= p->move_at) ? 2 : 0;
        const int32_t *row = (b >= p->null_from && b < p->null_to) ? 0 : prow;
        for (int i = 0; i < 2 * FR; ++i)
            bus.f[i] = b >= p->quiet_from ? 0.0f : noise(p->level);
        if (p->bad_words && b % 97 == 50) {
            bus.u[3] = 0x7fc00000u;  /* NaN */
            bus.u[17] = 0x7f800000u; /* +inf */
            bus.u[40] = 0xff800000u; /* -inf */
            bus.u[41] = 0x7f7fffffu; /* the largest float */
            bus.u[60] = 0x00000005u; /* a subnormal */
        }
        fx_scat_johnson(bus.f, &sj_st_a, row);
        emit(b, b == p->nb - 1);
    }
    ring_a_mode = 0;
    putchar('\n');
}

/* Two instances interleaved block by block, each its own state, ring and rows. */
static void run_two(int c, int nb)
{
    put_text("case ");
    put_dec(c);
    putchar('\n');
    int32_t rows_b[16];
    knobs(DENSE);
    timing(14400, 0, 1, 0, 0);
    for (int i = 0; i < 16; ++i)
        rows_b[i] = prow[i];
    rows_b[0] = 77 << 8;
    rows_b[2] = 64 << 8;
    rows_b[12] = (int32_t)fx_time_clock(17400, 1, 0);
    fx_scat_johnson_init(&sj_st_a, prow);
    fx_scat_johnson_init(&sj_st_b, rows_b);
    for (int b = 0; b < nb; ++b) {
        prow[13] = (int32_t)fx_time_step(3000, (uint32_t)(b * FR / 3000));
        for (int i = 0; i < 2 * FR; ++i)
            bus.f[i] = noise(2);
        fx_scat_johnson(bus.f, &sj_st_a, prow);
        emit(2 * b, 0);
        for (int i = 0; i < 2 * FR; ++i)
            bus.f[i] = noise(1);
        fx_scat_johnson(bus.f, &sj_st_b, rows_b);
        emit(2 * b + 1, b == nb - 1);
    }
    putchar('\n');
}

int test_main(void)
{
    static const struct plan cases[] = {
        /* knobs     tempo  step  hit   nb   stop       play  mov reinit quiet bad nanring t0  level  null  off  moved */
        { DEFAULTS, 14400, 0, 6000, 400, -1, -1, -1, 0, -1, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DENSE, 14400, 3000, 3000, 400, -1, -1, -1, 0, -1, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DEAREST, 36000, 1200, 1200, 600, -1, -1, -1, 0, -1, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DENSE, 14400, 0, 6000, 700, 200, 400, 400, 0, -1, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DEFAULTS, 14400, 0, 6000, 400, -1, -1, -1, 1, 200, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { SWAPPY, 12000, 0, 0, 1500, -1, -1, -1, 0, -1, 1 << 30, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DENSE, 14400, 0, 6000, 400, -1, -1, -1, 0, -1, 1 << 30, 1, 1, -1, -1, 1, 0, 0, 0, 0, 0 },
        { DENSE, 14400, 0, 6000, 400, -1, -1, -1, 0, -1, 1 << 30, 0, 0, 100, 200, 1, 0, 0, 0, 0, 0 },
        { DEAREST, 7200, 0, 0, 700, -1, -1, -1, 0, -1, 150, 0, 0, -1, -1, 1, 0, 0, 0, 0, 0 },
        /* repeats sounding when the record (300), the row (450), the ring (550) go and the ring moves (650): fades */
        { DEAREST, 36000, 1200, 1200, 750, -1, -1, -1, 0, -1, 1 << 30, 0, 0, 300, 302, 1, 450, 452, 550, 553, 650 },
    };
    const int n = (int)(sizeof cases / sizeof cases[0]);
    for (int c = 0; c < n; ++c)
        run_case(c, &cases[c]);
    run_two(n, 300);
    put_text("end ");
    hex(all);
    put_text(" ring ");
    put_dec(FX_SCAT_RING_LEN);
    putchar('\n');
    return 0;
}

#if defined(HOST_MAIN) || defined(OWN_MAIN)
int main(void)
{
    return test_main();
}
#endif
