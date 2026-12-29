/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
#ifndef FX_SCAT_BUFFERS_H
#define FX_SCAT_BUFFERS_H
#include <stdint.h>
#define FX_SCAT_GUARD 96
#define FX_SCAT_RING_LEN (48000 + FX_SCAT_GUARD)
#define FX_SCAT_RING_BYTES (4 * FX_SCAT_RING_LEN)
#define FX_SCAT_LMAX (FX_SCAT_RING_LEN - FX_SCAT_GUARD)

#ifdef FX_SCAT_TRACKS
/* Only the 16 known track states get a ring. A guard line separates rings.
 * Each neighbour owns one end. The watermark excludes old samples. */
_Static_assert(FX_SCAT_TRACKS == 16 && FX_SCAT_STRIDE >= 304, "Scat state layout");
_Static_assert(FX_SCAT_RING_BYTES % 64 == 0, "DDR cache line");
static inline float *fx_scat_buffer(void *state, int init)
{
    uintptr_t at = (uintptr_t)state;
    for (unsigned i = 0; i < FX_SCAT_TRACKS; ++i) {
        if (at != (uintptr_t)FX_SCAT_STATE + i * FX_SCAT_STRIDE) continue;
        uintptr_t address = (uintptr_t)FX_SCAT_DDR + 64u + i * (FX_SCAT_RING_BYTES + 64u);
        volatile uint32_t *head = (volatile uint32_t *)(address - 4u);
        volatile uint32_t *tail = (volatile uint32_t *)(address + FX_SCAT_RING_BYTES);
        const uint32_t marker = 0x534a0000u + i;
        if (init) {
            *head = marker;
            *tail = ~marker;
        }
        if (*head != marker || *tail != ~marker) return 0;
        return (float *)address;
    }
    return 0;
}
#define FX_SCAT_BEGIN(s) fx_scat_buffer((s), 1)
#define FX_SCAT_RING(s) fx_scat_buffer((s), 0)
#else
/* Numerical tests supply ordinary arrays, including a disappearing ring. */
float *fx_scat_ring_of(void *state);
#define FX_SCAT_RING(s) fx_scat_ring_of(s)
#define FX_SCAT_BEGIN(s) FX_SCAT_RING(s)
#endif
#endif
