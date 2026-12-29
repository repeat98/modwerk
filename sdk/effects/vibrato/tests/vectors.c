/* SPDX-License-Identifier: MIT
 * The same program under selsim and on the host: fx_vibrato_run on generated inputs (silence, impulses, a sine
 * sweep, noise) and word rows, every case from fx_vibrato_init; prints a 32-bit FNV-1a of each call's 64 output
 * words (eight to a line), a count of non-zero words in a case's last calls, and the case's first output block in
 * hex. Inputs come from integer generators and one float polynomial, so both builds feed identical bits. */
#include <stdio.h>
#include "fx_vibrato.h"

#define FR FX_VIBRATO_FRAMES

static union { float f[2 * FR]; uint32_t u[2 * FR]; } bus;
static struct fx_vibrato st;
static int32_t row[12];
static uint32_t lcg = 1u;

static uint32_t rnd(void)
{
    lcg = lcg * 1664525u + 1013904223u;
    return lcg;
}

static void hex(uint32_t w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4)
        putchar(D[(w >> s) & 15u]);
}

/* sin(2 pi phase): the same fold and polynomial as the port's, for the sweep */
static float tsin(uint32_t ph)
{
    float z = (float)(int32_t)((ph + 0x80000000u) >> 8) * 5.9604644775390625e-08f - 0.5f;
    if (z > 0.25f)
        z = 0.5f - z;
    else if (z < -0.25f)
        z = -0.5f - z;
    float z2 = z * z;
    return z * (6.28318548f + z2 * (-41.3417015f + z2 * (81.6052475f + z2 * (-76.7058563f + z2 * 42.0586929f))));
}

enum { SILENCE, IMPULSE, SWEEP, NOISE, TAIL };
static uint32_t sph, sinc;
static float sinc_f;
static int pos;

static void input(int kind, int call, int calls)
{
    for (int i = 0; i < FR; ++i, ++pos) {
        float l = 0.0f, r = 0.0f;
        if (kind == IMPULSE) {
            if (pos % 1500 == 100)
                l = (pos / 1500) & 1 ? -0.9f : 0.9f;
            r = -l;
        } else if (kind == SWEEP) {
            /* 20 Hz up, a factor 1.0008 a sample (to 20 kHz in about 0.18 s, then from 20 Hz again) */
            sph += sinc;
            sinc_f *= 1.0008f;
            if (sinc_f > 1789569.7e3f)
                sinc_f = 1789569.7f;
            sinc = (uint32_t)(int32_t)sinc_f;
            l = 0.8f * tsin(sph);
            r = 0.6f * tsin(sph + 0x40000000u);
        } else if (kind == NOISE || (kind == TAIL && call < calls / 3)) {
            l = (float)(int32_t)(rnd() >> 9) * (1.0f / 4194304.0f) - 1.0f;
            r = (float)(int32_t)(rnd() >> 9) * (1.0f / 4194304.0f) - 1.0f;
        }
        bus.f[i] = l;
        bus.f[FR + i] = r;
    }
}

static void words(int spd, int dep, int slew, int wid, int mix, int shp)
{
    for (int i = 0; i < 12; ++i)
        row[i] = 0;
    row[0] = spd << 8;
    row[1] = dep << 8;
    row[2] = slew << 8;
    row[3] = wid << 8;
    row[5] = mix << 8;
    row[6] = shp << 8;
}

/* automation: every slot a new word (fractions included) every call, SHP through all four every 50 calls;
 * mode 2: MIX toggles 0 / 127 every 20 calls */
static void automate(int mode, int call)
{
    if (mode == 1) {
        for (int i = 0; i < 6; ++i)
            row[i] = (int32_t)(rnd() >> 17);                 /* 0 .. 32767 */
        row[6] = (int32_t)(((call / 50) & 3) << 13 | (rnd() >> 19));
    } else if (mode == 2)
        row[5] = (call / 20) & 1 ? 0 : 127 << 8;
}

static void run(int id, int kind, int calls, int mode)
{
    uint32_t nz = 0;
    fx_vibrato_init(&st);
    sph = 0;
    sinc_f = 1789569.7f;          /* 20 Hz at 48 kHz, 2^32 a cycle */
    sinc = 1789569u;
    pos = 0;
    printf("case %d\n", id);
    for (int b = 0; b < calls; ++b) {
        input(kind, b, calls);
        automate(mode, b);
        fx_vibrato_run(bus.f, &st, row);
        uint32_t h = 2166136261u;
        for (int i = 0; i < 2 * FR; ++i) {
            h ^= bus.u[i];
            h *= 16777619u;
            if (b >= calls - calls / 3 && bus.u[i] != 0)
                ++nz;
        }
        if (b == 0) {
            for (int i = 0; i < 2 * FR; ++i) {
                hex(bus.u[i]);
                putchar(i % 8 == 7 ? '\n' : ' ');
            }
        }
        hex(h);
        putchar(b % 8 == 7 || b == calls - 1 ? '\n' : ' ');
    }
    printf("nonzero-in-last-third %u\n", nz);
}

int test_main(void)
{
    words(80, 48, 0, 0, 127, 0);
    run(0, SILENCE, 40, 0);
    run(1, IMPULSE, 120, 0);
    words(127, 127, 127, 127, 64, 0);            /* SINE, every main value at its top, MIX 64 */
    run(2, SWEEP, 150, 0);
    words(127, 127, 127, 127, 64, 32);           /* TRI */
    run(3, NOISE, 100, 0);
    words(127, 127, 127, 127, 64, 64);           /* SQR */
    run(4, NOISE, 100, 0);
    words(127, 127, 127, 127, 64, 96);           /* RND: a half cycle each 48 calls */
    run(5, NOISE, 300, 0);
    words(100, 90, 40, 64, 127, 96);             /* RND, WID 64 */
    run(6, SWEEP, 300, 0);
    words(0, 127, 0, 127, 127, 64);              /* SQR at the line's cap */
    run(7, SWEEP, 150, 0);
    words(80, 48, 0, 0, 127, 0);
    run(8, NOISE, 400, 1);                       /* automation, SHP switches */
    words(94, 100, 0, 32, 127, 0);
    run(9, IMPULSE, 160, 2);                     /* MIX 0 / 127 */
    words(127, 127, 127, 127, 127, 96);
    run(10, TAIL, 150, 0);                       /* noise, then silence: exact zeros in the last third */
    words(80, 48, 0, 0, 127, 0);
    run(11, TAIL, 150, 0);
    printf("end\n");
    return 0;
}

#ifdef HOST
#include <xmmintrin.h>
int main(int argc, char **argv)
{
    (void)argv;
    if (argc > 1)                               /* the SHARC has no subnormals: flush them, as it does */
        _mm_setcsr(_mm_getcsr() | 0x8040);
    return test_main();
}
#endif
