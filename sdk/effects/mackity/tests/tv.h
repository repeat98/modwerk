/* Test vectors for fx_mackity, the same on the host and on the SHARC: integer arithmetic only, then an
 * exact int -> float conversion and a power-of-two scale, so both see bit-identical input. */
#ifndef TV_H
#define TV_H
#include <stdint.h>

#define TV_FRAMES 32

enum { SIG_ZERO, SIG_IMPULSE, SIG_SINE, SIG_SWEEP, SIG_NOISE, SIG_DC, SIG_SQUARE, SIG_NYQUIST, SIG_BURST };

struct tv_sig { int kind; int amp_shift; int32_t arg; };  /* amplitude 2^-amp_shift (0 = full scale) */
struct tv_knob { int block, trim, pad; };
struct tv_case {
    const char *name;
    int blocks_host, blocks_sim;
    struct tv_sig l, r;
    struct tv_knob knobs[4];                                  /* block -1 ends the list */
};

/* Phase increments at 48 kHz as integers: selcc's double is 32 bits, so a constant expression in
 * double would differ from the host's. */
#define HZ_1000 89478485
#define HZ_5300 474235972
#define HZ_9100 814254217

static const struct tv_case tv_cases[] = {
    { "defaults-sweep-noise", 900, 900, { SIG_SWEEP, 1, 0 }, { SIG_NOISE, 1, 1 }, { { 0, 13, 127 }, { -1, 0, 0 } } },
    { "defaults-impulse", 300, 100, { SIG_IMPULSE, 1, 0 }, { SIG_IMPULSE, 0, 100 }, { { 0, 13, 127 }, { -1, 0, 0 } } },
    { "trim0-silent", 100, 40, { SIG_SINE, 1, HZ_1000 }, { SIG_NOISE, 1, 2 }, { { 0, 0, 127 }, { -1, 0, 0 } } },
    { "trim127-sine-noise", 300, 100, { SIG_SINE, 1, HZ_1000 }, { SIG_NOISE, 1, 3 }, { { 0, 127, 127 }, { -1, 0, 0 } } },
    { "trim127-9k1-sweep-fs", 300, 100, { SIG_SINE, 0, HZ_9100 }, { SIG_SWEEP, 0, 0 }, { { 0, 127, 127 }, { -1, 0, 0 } } },
    { "trim5-sine-sweep", 300, 100, { SIG_SINE, 0, HZ_1000 }, { SIG_SWEEP, 0, 0 }, { { 0, 5, 127 }, { -1, 0, 0 } } },
    { "trim64-pad100", 300, 100, { SIG_SINE, 2, HZ_5300 }, { SIG_NOISE, 2, 4 }, { { 0, 64, 100 }, { -1, 0, 0 } } },
    { "pad0-silent", 50, 20, { SIG_SINE, 1, HZ_1000 }, { SIG_NOISE, 1, 5 }, { { 0, 13, 0 }, { -1, 0, 0 } } },
    { "trim40-pad90-fs", 300, 100, { SIG_NOISE, 0, 6 }, { SIG_SWEEP, 0, 0 }, { { 0, 40, 90 }, { -1, 0, 0 } } },
    { "silence", 100, 40, { SIG_ZERO, 0, 0 }, { SIG_ZERO, 0, 0 }, { { 0, 26, 127 }, { -1, 0, 0 } } },
    { "burst-tail-trim127", 15000, 100, { SIG_BURST, 1, 7 }, { SIG_BURST, 1, 8 }, { { 0, 127, 127 }, { -1, 0, 0 } } },
    { "burst-tail-trim13", 15000, 60, { SIG_BURST, 1, 9 }, { SIG_BURST, 1, 10 }, { { 0, 13, 127 }, { -1, 0, 0 } } },
    { "dc-step", 15000, 60, { SIG_DC, 0, 0 }, { SIG_DC, 1, 1 }, { { 0, 13, 127 }, { -1, 0, 0 } } },
    { "glide", 300, 100, { SIG_SINE, 2, HZ_1000 }, { SIG_NOISE, 2, 11 },
      { { 0, 127, 0 }, { 8, 13, 127 }, { 40, 64, 64 }, { 41, 0, 127 } } },
    { "extreme-square-nyquist", 300, 100, { SIG_SQUARE, 0, 240 }, { SIG_NYQUIST, 0, 0 }, { { 0, 127, 127 }, { -1, 0, 0 } } },
};
#define TV_NCASES ((int)(sizeof tv_cases / sizeof tv_cases[0]))

struct tv_gen { uint32_t phase, inc, rnd; int32_t n; };

static void tv_gen_init(struct tv_gen *g, const struct tv_sig *s)
{
    g->phase = 0;
    g->inc = s->kind == SIG_SWEEP ? 1789570u : (uint32_t)s->arg;     /* sweep from 20 Hz */
    g->rnd = 0x12345678u + 0x9e3779b9u * (uint32_t)s->arg;
    g->n = 0;
}

/* sin(2 pi phase / 2^32) in Q15: a parabola with the 0.225 correction (about 0.1 % off a sine). */
static int32_t tv_sin_q15(uint32_t phase)
{
    int32_t t = (int32_t)(phase >> 16) - 32768;                          /* -pi .. pi as -32768 .. 32767 */
    int32_t at = t < 0 ? -t : t;
    int32_t y = (4 * t * (32768 - at)) >> 15;                             /* sin(pi t) ~ 4 t (1 - |t|) */
    int32_t ay = y < 0 ? -y : y;
    y += (((y * ay) >> 15) - y) * 14746 >> 16;                           /* + 0.225 (y |y| - y) */
    return -y;                                                            /* t = -1 at phase 0 */
}

static float tv_scale(int32_t q, int bits, int amp_shift)
{
    float v = (float)q;                                                   /* |q| < 2^24: exact */
    float k = 1.0f;
    for (int i = 0; i < bits + amp_shift; ++i)
        k *= 0.5f;
    return v * k;
}

static float tv_sample(struct tv_gen *g, const struct tv_sig *s)
{
    int32_t n = g->n++;
    switch (s->kind) {
    case SIG_IMPULSE:
        return n == s->arg ? tv_scale(1 << 23, 23, s->amp_shift) * (s->arg ? -0.875f : 1.0f) : 0.0f;
    case SIG_SINE: {
        float v = tv_scale(tv_sin_q15(g->phase), 15, s->amp_shift);
        g->phase += g->inc;
        return v * (s->amp_shift ? 1.0f : 0.875f);
    }
    case SIG_SWEEP: {
        float v = tv_scale(tv_sin_q15(g->phase), 15, s->amp_shift);
        g->phase += g->inc;
        if (g->inc < 1789569707u)                                          /* stop at 20 kHz */
            g->inc += g->inc >> 12;
        return v;
    }
    case SIG_NOISE:
    case SIG_BURST:
        g->rnd = g->rnd * 1664525u + 1013904223u;
        if (s->kind == SIG_BURST && n >= 50 * TV_FRAMES)
            return 0.0f;
        return tv_scale((int32_t)(g->rnd >> 8) - 8388608, 23, s->amp_shift);
    case SIG_DC:
        return tv_scale(s->amp_shift ? -1 : 29, s->amp_shift ? 1 : 5, 0);  /* 0.90625 and -0.5 */
    case SIG_SQUARE:
        return (n / s->arg) & 1 ? -1.0f : 1.0f;                          /* 100 Hz at arg 240 */
    case SIG_NYQUIST:
        return n & 1 ? -1.0f : 1.0f;
    default:
        return 0.0f;
    }
}

/* One block of case input into bus (32 left, 32 right). */
static void tv_block(struct tv_gen *gl, struct tv_gen *gr, const struct tv_case *c, float *bus)
{
    for (int i = 0; i < TV_FRAMES; ++i) {
        bus[i] = tv_sample(gl, &c->l);
        bus[TV_FRAMES + i] = tv_sample(gr, &c->r);
    }
}
#endif
