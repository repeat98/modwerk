/* SPDX-License-Identifier: MIT
 * The host's copy of machine.c's render: the packer's two calls a frame, through send.c, into a record a block. */
#include "bridge.c"
#include "lease_stub.h"
#define pair site_pair
#define FEATURE 1u
static uint32_t memory[2][8][84];
static uint32_t ping;
#define RECORDS memory
#define PING ping
#include "send.c"
#undef pair

static uint32_t *call(Wave *w, const WaveControls *c, unsigned track, uint32_t *h, unsigned start, unsigned n, unsigned *took_it)
{
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    if (n) {
        unsigned dsp = (unsigned)wave_dsp(w, c, track, h, start, n);
        if (!dsp) wave_play(w, c, h + 4, n);
        *took_it = dsp;
    }
    return h + 4 + 2 * n;
}

/* `busy` lines of the core belong to others. refused[b]: the base refuses the frame's lease. A record whose first word
 * is not the signature was rendered here. With `reference`, wave_play makes the same blocks from the same states. */
void site(const WaveControls *controls, const uint32_t *inc, const uint8_t *trig, const uint8_t *split, const uint8_t *refused,
          unsigned track, unsigned busy, unsigned blocks, uint16_t *records, int16_t *reference, unsigned *bad)
{
    static Wave w, r;
    uint32_t lr[32];
    wave_reset(&w), wave_reset(&r);
    took = 0, last = 0, held.start = 0;
    for (unsigned t = 0; t < 3; ++t) line_of[track >> 2][t].owner = t + busy > 2 ? 99 : 0, line_of[track >> 2][t].used = clock;
    for (unsigned b = 0; b < blocks; ++b, records += HALVES, ping ^= 1) {
        const WaveControls *c = controls + b;
        unsigned s = split[b], took_it = 0;
        uint32_t *h = memory[ping][track];
        refuse = refused[b];
        for (unsigned i = 0; i < 3; ++i) if (line_of[track >> 2][i].owner == 99) line_of[track >> 2][i].used = clock + (track <= last);
        for (unsigned k = 0; k < 84; ++k) h[k] = 0xdeadbeef;
        wave_prepare(&w, c, inc[b]), wave_prepare(&r, c, inc[b]);
        h = call(&w, c, track, h, 0, s, &took_it);
        if (trig[b]) wave_note(&w, c);
        call(&w, c, track, h, s, 16 - s, &took_it);
        for (unsigned k = 0; k < HALVES; ++k) records[k] = ((uint16_t *)memory[ping][track])[k];
        if (!took_it) for (unsigned k = 0; k < 16; ++k) records[8 + k] = memory[ping][track][(k < s ? 4 : 8) + 2*k] >> 16, records[0] = 0;
        if (reference) {
            if (s) wave_play(&r, c, lr, s);
            if (trig[b]) wave_note(&r, c);
            wave_play(&r, c, lr + 2*s, 16 - s);
            for (unsigned k = 0; k < 16; ++k) *reference++ = (int16_t)(lr[2*k] >> 16);
            for (unsigned k = 0; k < 8; ++k) *bad += w.ph[k] != r.ph[k];
            *bad += w.sub != r.sub || w.sub2 != r.sub2 || w.lfo != r.lfo || w.sweep != r.sweep || w.fade != r.fade;
        }
    }
}
