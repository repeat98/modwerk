/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98
 * Render the same two tracks separately and interleaved. Both start with junk
 * in every byte, use conflicting programs, change banks partway through and
 * reuse their state. The first stretch of each track wraps its entire delay. */
#include <stdint.h>
#include "fx_midiverb.h"

#ifndef INSTANCE_BLOCKS
#define INSTANCE_BLOCKS 1560
#endif
#define FRAMES FX_MIDIVERB_FRAMES

#pragma section("seg_l1_bss")
static struct fx_midiverb pair[2];

static void dirty(int track, uint32_t fill)
{
    unsigned char *p = (unsigned char *)(void *)&pair[track];
    for (unsigned int i = 0; i < sizeof pair[track]; ++i)
        p[i] = (unsigned char)(fill + i * 13);
}

static uint32_t run(int track, int block, uint32_t hash)
{
    float bus[2 * FRAMES];
    int32_t row[16] = {0};
    /* Start on an LFO program and a long reverb. Exercise overlapping decodes,
     * a second change during preparation, and a tail kill on just one track. */
    int pick = block < 1040 ? 0 : (block - 1040) / 66 + 1;
    if (block == 1057 || block == 1058) pick = 11;
    row[0] = ((track ? 103 : 111) + 37 * pick) % 128 * 256;
    row[1] = (19223 + 41 * block + track) & 32767;
    row[3] = ((track ? 0 : 1) + pick) % 3 * (43 * 256);
    row[5] = track ? 127 * 256 : ((block * 233 + 2059) & 32767);
    row[14] = track && block >= 1215 && block < 1220;
    for (int i = 0; i < 2 * FRAMES; ++i) {
        uint32_t k = ((uint32_t)block * 76543u + 17u * i + track) * 1664525u;
        bus[i] = (float)((int32_t)k >> 9) * (1.0f / 8388608.0f);
    }
    if (!block || block == 1389 + track)
        fx_midiverb_init(pair + track, row);
    fx_midiverb(bus, pair + track, row);
    for (int i = 0; i < 2 * FRAMES; ++i) {
        union { float f; uint32_t u; } out;
        out.f = bus[i];
        hash = (hash ^ out.u) * 16777619u;
    }
    return hash;
}

int main(void)
{
    uint32_t want[2], got[2];
    for (int track = 0; track < 2; ++track) {
        want[track] = got[track] = 2166136261u;
        dirty(track, 51u);
        for (int n = 0; n < INSTANCE_BLOCKS; ++n)
            want[track] = run(track, n, want[track]);
        dirty(track, 159u);
    }
    for (int n = 0; n < INSTANCE_BLOCKS; ++n)
        for (int track = 0; track < 2; ++track)
            got[track] = run(track, n, got[track]);
    return got[0] != want[0] || got[1] != want[1] || got[0] == got[1];
}
