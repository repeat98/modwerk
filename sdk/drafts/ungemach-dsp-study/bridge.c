/* SPDX-License-Identifier: MIT
 * Ungemach control producer and A/B harness. See LICENSE for original credit. */
#include "engine.c"
#include "ug_control.h"

static inline uint32_t lane(unsigned word) { return (uint32_t)word << 16; }

static void packet(Ungemach *k, const UgControls *c, volatile uint32_t *p)
{
    p[0] = p[2] = 0;
    /* The original loads these BEFORE updating the frame. */
    p[3] = lane(k->fr.a1);
    p[4] = lane(k->fr.a2);
    p[5] = lane(k->fr.a3);
    unsigned slow = !k->fr.ready || !k->vskip;
    if (slow) {
        ug_control_frame(k, c, k->fr.ready ? UG_SLOW : 1);
        ug_levels(k, c);
        k->vskip = UG_SLOW - 1;
        p[16] = lane(k->fr.inc[0] >> 16);
        p[17] = lane(k->fr.inc[0]);
        p[18] = lane(k->r2q >> 10);
        p[19] = lane(k->r3q >> 10);
        /* Four biased detune corrections in three words. */
        for (unsigned j = 0; j < 4; ++j) {
            unsigned d[4];
            for (unsigned i = 0; i < 4; ++i) {
                unsigned v = 4*j+i;
                d[i] = 1024 + (((ug_spread[v]*256 + k->vdrift[v])*UG_CENT) >> 16);
            }
            for (unsigned i = 0; i < 3; ++i)
                p[20+3*j+i] = lane(d[i] | ((d[3] >> (4*i)) << 12));
        }
    } else {
        for (unsigned i = 16; i < 32; ++i) p[i] = 0;
        --k->vskip;
        if ((k->pk | k->pc) && (c->pnch & 127)) ug_levels(k, c);
    }
    p[1] = lane(0x8000 | (slow << 14) | ((k->fr.width & 3) << 12));
    p[6] = lane(k->fr.fm);
    p[7] = lane(k->fr.fbk);
    p[8] = lane(k->fr.sat | ((unsigned)k->pos << 8));
    p[9] = lane(k->fr.gfd);
    /* Preserve the order of the four draws relative to drift and free RATE. */
    for (unsigned i = 10; i < 14; ++i) p[i] = lane(noise(k) + 32768);

    p[14] = p[15] = 0;
    if (!(k->wleft[0] | k->wleft[1] | k->wleft[2] | k->wleft[3])) return;
    for (unsigned t = 0; t < UG_GROUPS; ++t) {
        unsigned g = k->slice++ & 3;
        if (!k->wleft[g]) continue;
        unsigned s = UG_SLICES - k->wleft[g]--;
        unsigned mip = k->gmip[g], cubic = ug_mip_shift[mip] != 0;
        unsigned a = k->pos >> 8, b = a < UG_WAVES-1 ? a+1 : a;
        /* Omit the repeated endpoints. Short tables start one point back. */
        unsigned off = ug_mip_off[mip] - mip + (cubic ? ((8*s-1)&63) : 32*s);
        p[1] |= lane(((8*g+s+1) << 1) | cubic);
        p[14] = lane(768*a + off);
        p[15] = lane(768*b + off);
        break;
    }
}

#ifndef UG_CF
#include <string.h>

void stream(const uint16_t *row, unsigned n, uint32_t *words, int16_t *pcm)
{
    Ungemach state;
    ug_reset(&state);
    for (unsigned i = 0; i < n; ++i, row += 12) {
        UgControls c = {row[0], row[1] >> 8, row[1], row[2], row[3], row[4], row[5],
                        row[6], row[7], row[8], row[11], row[9]};
        if (row[10]) ug_punch(&state);
        if (words) packet(&state, &c, words + 32*i);
        else ug_render(&state, &c, pcm + 32*i, pcm + 32*i + 16, 16);
    }
}

void tables(int16_t *bank, int16_t *sine_table, int16_t *curve, uint32_t *seed)
{
    Ungemach state;
    ug_reset(&state);
    memcpy(seed, state.ph, sizeof state.ph);
    memcpy(seed+16, state.phs, sizeof state.phs);
    memcpy(sine_table, ug_sine, 1024*sizeof(int16_t));
    memcpy(curve, ug_bend, sizeof ug_bend);
    for (unsigned w = 0; w < UG_WAVES; ++w)
        for (unsigned m = 0; m < UG_MIPS; ++m) {
            unsigned n = UG_WAVE_LEN >> ug_mip_shift[m];
            memcpy(bank, ug_waves + UG_WAVE_STRIDE*w + ug_mip_off[m], n*sizeof(int16_t));
            bank += n;
        }
}
#endif
