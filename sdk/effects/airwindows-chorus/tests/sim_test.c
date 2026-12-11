/* The same test vectors through fx_airwindows_chorus in selsim and on the host: a hash of every block's 64 output
 * words (FNV-1a over the bit patterns), the words of the first and last block in hex, and per case a hash of all
 * blocks and the count of exactly zero words in the case's last 32 blocks. The inputs are made here with integer and
 * float arithmetic only (an LCG, a phase word and a polynomial sine), so both builds see the same bits.
 * Host: gcc -DHOST_MAIN sim_test.c fx_airwindows_chorus.c. SHARC: test_main under xtest's main.c. */
#include <stdio.h>
#include <stdint.h>
#include "fx_airwindows_chorus.h"

#ifdef STATE_L1
static struct fx_airwindows_chorus st;
#else
#pragma section("seg_l2_bss")
static struct fx_airwindows_chorus st;
#endif
static union { float f[64]; uint32_t u[64]; } bus;
static uint32_t seed;

static float rnd(void)
{
    seed = seed * 1664525u + 1013904223u;
    return (float)(int32_t)(seed >> 8) * (1.0f / 8388608.0f) - 1.0f;   /* [-1, 1) in 2^-23 steps */
}

/* sin(2 pi phase / 2^32), the same polynomial the effect uses, for the sweep */
static float psin(uint32_t phase)
{
    float x = (float)(int32_t)(phase >> 8) * (1.0f / 8388608.0f);      /* [-1, 1) */
    float a = x < 0.0f ? -x : x;
    float y = a > 0.5f ? 1.0f - a : a;
    float y2 = y * y;
    float s = y * (3.141592502593994f + y2 * (-5.1677069664001465f + y2 * (2.5500314235687256f +
              y2 * (-0.5980451703071594f + y2 * 0.0772201269865036f))));
    return x < 0.0f ? -s : s;
}

static void hex(uint32_t w)
{
    static const char D[] = "0123456789abcdef";
    for (int s = 28; s >= 0; s -= 4)
        putchar(D[(w >> s) & 15u]);
}

enum { SIL, IMP, SWEEP, NOISE, NOISE_THEN_SIL };
/* per case: the signal, blocks, the three knobs (SPD, RNG, DEP; -1 the init default), every slot set to `rest` first
 * when rest >= 0, automation (knobs flip every 4 blocks), the level */
struct tcase { int sig, blocks, spd, rng, dep, rest, automate; float amp; };
static const struct tcase cases[] = {
    { SIL, 40, -1, -1, 127, -1, 0, 0.0f },                 /* 0 silence, send default */
    { IMP, 300, 127, 127, 127, -1, 0, 1.0f },              /* 1 impulse, dearest */
    { IMP, 300, 0, 127, 127, -1, 0, 1.0f },                /* 2 impulse, LFO stopped, longest delay */
    { SWEEP, 300, -1, -1, 127, -1, 0, 0.8f },              /* 3 sine sweep 20 Hz-20 kHz, send default */
    { SWEEP, 300, 30, 110, 100, -1, 0, 0.9f },             /* 4 sine sweep, slow and wide, part depth */
    { NOISE, 300, 127, 127, 127, -1, 0, 0.7f },            /* 5 noise, dearest */
    { NOISE, 300, 64, 64, 64, -1, 1, 1.0f },               /* 6 noise, every knob automated */
    { NOISE, 100, -1, -1, -1, 0, 0, 1.0f },                /* 7 noise, every slot 0 (no depth) */
    { NOISE, 300, -1, -1, -1, 127, 0, 0.9f },              /* 8 noise, every slot 127 */
    { NOISE_THEN_SIL, 5400, 64, 64, 127, -1, 0, 1.0f },   /* 9 noise for 60 blocks, then silence: the tail */
};

int test_main(void)
{
    uint32_t all = 2166136261u;
    for (int c = 0; c < (int)(sizeof cases / sizeof cases[0]); ++c) {
        const struct tcase *k = &cases[c];
        fx_airwindows_chorus_init(&st);
        if (k->rest >= 0)
            for (int i = 0; i < 12; ++i)
                fx_airwindows_chorus_set(&st, i, k->rest);
        if (k->spd >= 0) fx_airwindows_chorus_set(&st, 0, k->spd);
        if (k->rng >= 0) fx_airwindows_chorus_set(&st, 1, k->rng);
        if (k->dep >= 0) fx_airwindows_chorus_set(&st, 5, k->dep);
        seed = 1u + (uint32_t)c;
        uint32_t ph = 0u, inc = 1789570u;                   /* 20 Hz at 48 kHz */
        float finc = (float)inc;
        uint32_t chash = 2166136261u;
        int zeros = 0, last = -1;
        printf("case %d\n", c);
        for (int b = 0; b < k->blocks; ++b) {
            if (k->automate && b % 4 == 0) {
                fx_airwindows_chorus_set(&st, 0, (b * 37) & 127);
                fx_airwindows_chorus_set(&st, 1, (b * 53 + 11) & 127);
                fx_airwindows_chorus_set(&st, 5, (b / 4) % 3 == 0 ? 0 : (b / 4) % 3 == 1 ? 127 : (b * 29) & 127);
            }
            for (int i = 0; i < 32; ++i) {
                float l = 0.0f, r = 0.0f;
                switch (k->sig) {
                case IMP:
                    l = (b == 0 && i == 5) ? k->amp : 0.0f;
                    r = (b == 1 && i == 7) ? -k->amp : 0.0f;
                    break;
                case SWEEP:
                    l = k->amp * psin(ph);
                    r = k->amp * psin(ph + 0x40000000u);
                    ph += inc;
                    finc *= 1.000719686f;                   /* x1000 over 9,600 samples */
                    inc = (uint32_t)(int32_t)finc;
                    break;
                case NOISE:
                    l = k->amp * rnd();
                    r = k->amp * rnd();
                    break;
                case NOISE_THEN_SIL:
                    if (b < 60) {
                        l = k->amp * rnd();
                        r = k->amp * rnd();
                    }
                    break;
                default:
                    break;
                }
                bus.f[i] = l;
                bus.f[32 + i] = r;
            }
            fx_airwindows_chorus(bus.f, &st);
            uint32_t h = 2166136261u;
            for (int i = 0; i < 64; ++i) {
                h = (h ^ bus.u[i]) * 16777619u;
                if (b >= k->blocks - 32 && (bus.u[i] & 0x7fffffffu) == 0u)
                    ++zeros;
                if ((bus.u[i] & 0x7fffffffu) != 0u)
                    last = b;
            }
            chash = (chash ^ h) * 16777619u;
            if (b == 0 || b == k->blocks - 1) {
                for (int i = 0; i < 64; ++i) {
                    hex(bus.u[i]);
                    putchar((i & 7) == 7 ? '\n' : ' ');
                }
            }
            hex(h);
            putchar((b & 7) == 7 ? '\n' : ' ');
        }
        printf("\ncase %d hash ", c);
        hex(chash);
        printf(" zeros-in-last-32-blocks %d of 2048 last-nonzero-block %d\n", zeros, last);
        all = (all ^ chash) * 16777619u;
    }
    printf("all ");
    hex(all);
    printf("\nend\n");
    return 0;
}

#ifdef HOST_MAIN
int main(void)
{
    return test_main();
}
#endif
