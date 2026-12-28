/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* Scat Johnson for the Digitakt II's sound chip: an insert effect for one track ("api": "params").
 *
 *   fx_scat_johnson_init(state, params)        when the track's effect is chosen
 *   fx_scat_johnson(bus, state, params)        once a 32-sample block, bus[0..31] left, bus[32..63] right, in place
 *
 * params is the track's row: slots 0-11 the knobs (value << 8, fraction bits under an LFO), slot 12 CLOCK and slot 13
 * STEP the timing record (fx_time.h). Without a timing record (tempo120 0), without params or without a ring
 * (fx_scat_buffers.h) the block passes unchanged; if one of them goes away while a repeat sounds, that block fades
 * the repeat out over its 32 samples first (no click), and later blocks pass unchanged. The port of the Octatrack
 * module's reference.py: the seeded decisions are its integer code; the audio path is float. See NOTES.md. */
#ifndef FX_SCAT_JOHNSON_H
#define FX_SCAT_JOHNSON_H

#include <stdint.h>

#define FX_SCAT_JOHNSON_FRAMES 32
#define FX_SCAT_MARKS 16 /* tick marks kept for SWAP (the Octatrack: 8); a power of two */

struct fx_scat_johnson {
    float *ring;        /* the ring this instance was started on */
    int32_t live;       /* 1: started with a row (0 after init without params, or once the record, row or ring went) */
    /* knobs, decoded once a block */
    int32_t seed, dens, size, len, gate, mode, vary, ptch, rev, filt, swap;
    float mix;
    /* the grid */
    int32_t step, d, m, tlen, half; /* samples a 1/16, ticks a step, ticks a unit, samples a tick, half a step */
    int32_t tkey;                   /* the tempo120 step came from (STEP 0), so it is divided once a tempo; else 0 */
    int32_t ph, tk, pos;            /* samples into the tick, ticks into the step, step of the 16-step cycle */
    int32_t notes, plays, since;    /* last NOTE and PLAY counts; blocks since the last PLAY's step 0 */
    int32_t was_stopped, armed, hold; /* the transport as the Octatrack's x36, x37, x38 */
    int32_t quiet;      /* samples of silence in */
    float peak;         /* this block's loudest mono sample */
    /* the writer */
    int32_t w, rec, filled; /* write position, recording, the watermark (words written since start) */
    /* the event */
    int32_t ev, unit, units, ulen, uat, cap, srclen, src, h0, utk, pending, live_unit;
    /* the read head: pos4 / 4 samples from src (every rate is a whole number of quarter samples), moving rate / 2^21
     * a sample; rel: samples into the unit at which its gate closes */
    int32_t pos4, rate, rel;
    /* the filter: z += (w - z) g; y = w fb + z fc */
    float g, fb, fc, z;
    /* the envelopes, Q23 integer ramps (the gate's and MIX's) */
    int32_t env, envs, menv, menvs;
    float wet;          /* the last sample's gated repeat: held for the fade when the record, row or ring goes */
    /* tick marks for SWAP */
    int32_t marks[FX_SCAT_MARKS];
    int32_t nmarks, mi;
};

void fx_scat_johnson_init(struct fx_scat_johnson *s, const int32_t *params);
void fx_scat_johnson(float *bus, struct fx_scat_johnson *s, const int32_t *params);

#endif
