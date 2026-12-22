/* SPDX-License-Identifier: MIT */
/* Host glue for the ctypes tests: one call runs many blocks of fx_lofi2 on planar float input, a params row a block.
 * ftz: run with x86 flush-to-zero and denormals-are-zero, as the SHARC treats subnormals. */
#include <stdint.h>
#include <xmmintrin.h>
#include "fx_lofi2.h"

int lofi2_state_bytes(void)
{
    return (int)sizeof(struct fx_lofi2);
}

/* Returns the number of non-finite output samples seen. stats[0] counts subnormal outputs, stats[1] subnormal
 * state words after any block, stats[2] non-finite state words. */
int lofi2_run(const float *inl, const float *inr, float *outl, float *outr, int blocks, const int32_t *rows,
              int init, int ftz, unsigned char *state, int32_t *stats)
{
    unsigned int csr = _mm_getcsr();
    if (ftz)
        _mm_setcsr(csr | 0x8040);
    struct fx_lofi2 *s = (struct fx_lofi2 *)state;
    if (init)
        fx_lofi2_init(s, rows);
    float bus[2 * FX_LOFI2_FRAMES];
    int bad = 0;
    for (int b = 0; b < blocks; ++b) {
        for (int i = 0; i < FX_LOFI2_FRAMES; ++i) {
            bus[i] = inl[b * FX_LOFI2_FRAMES + i];
            bus[FX_LOFI2_FRAMES + i] = inr[b * FX_LOFI2_FRAMES + i];
        }
        fx_lofi2(bus, s, rows + 16 * b);
        for (int i = 0; i < FX_LOFI2_FRAMES; ++i) {
            float l = bus[i], r = bus[FX_LOFI2_FRAMES + i];
            outl[b * FX_LOFI2_FRAMES + i] = l;
            outr[b * FX_LOFI2_FRAMES + i] = r;
            union { float f; uint32_t u; } a, c;
            a.f = l;
            c.f = r;
            if ((a.u & 0x7f800000u) == 0x7f800000u || (c.u & 0x7f800000u) == 0x7f800000u)
                ++bad;
            if (((a.u & 0x7f800000u) == 0 && (a.u & 0x7fffffu)) || ((c.u & 0x7f800000u) == 0 && (c.u & 0x7fffffu)))
                ++stats[0];
        }
        const uint32_t *w = (const uint32_t *)s;
        for (unsigned i = 0; i < sizeof(struct fx_lofi2) / 4; ++i) {
            if (i >= 5 && i <= 12 && i != 8)
                continue;                   /* the int words: amph, step, inc, phase, srr, running, bexp */
            if ((w[i] & 0x7f800000u) == 0 && (w[i] & 0x7fffffu))
                ++stats[1];
            if ((w[i] & 0x7f800000u) == 0x7f800000u)
                ++stats[2];
        }
    }
    _mm_setcsr(csr);
    return bad;
}
