/* SPDX-License-Identifier: MIT
 * The host's copy of machine.c's render: the packer's two calls a frame, through send.c, into a record a frame. */
#include "bridge.c"
#include "lease_stub.h"
#define FEATURE 1u
static uint32_t memory[2][8][84];
static uint32_t ping;
#define RECORDS memory
#define PING ping
#include "send.c"

static uint32_t *call(Ungemach *k, const UgControls *c, unsigned track, uint32_t *h, unsigned start, unsigned n, int fresh, unsigned *dsp)
{
    h[0] = n, h[1] = start, h[2] = 0x04000000u, h[3] = start << 26;
    if (n && !(*dsp = (unsigned)ug_dsp(k, c, track, h, start, n))) ug_render_out(k, c, h + 4, n, fresh);
    return h + 4 + 2 * n;
}

/* A record whose first word is not the signature was rendered here: its samples follow at 8. */
void site(const uint16_t *row, const uint8_t *split, const uint8_t *refused, unsigned track, unsigned n, uint16_t *records)
{
    static Ungemach k;
    ug_reset(&k);
    took = made = holding = 0;
    for (unsigned f = 0; f < n; ++f, row += 12, records += HALVES, ping ^= 1) {
        UgControls c = { row[0], (uint8_t)(row[1] >> 8), (uint8_t)row[1], (uint8_t)row[2], row[3], (uint8_t)row[4], (uint8_t)row[5],
                         (uint8_t)row[6], (uint8_t)row[7], (uint8_t)row[8], (uint8_t)row[11], row[9] };
        const unsigned s = split[f];
        unsigned dsp = 0;
        uint32_t *h = memory[ping][track];
        refuse = refused[f];
        for (unsigned i = 0; i < 84; ++i) h[i] = 0xdeadbeef;
        h = call(&k, &c, track, h, 0, s, 1, &dsp);
        if (row[10]) ug_punch(&k);
        call(&k, &c, track, h, s, 16 - s, !s, &dsp);
        for (unsigned i = 0; i < HALVES; ++i) records[i] = ((uint16_t *)memory[ping][track])[i];
        if (!dsp) for (unsigned i = 0; i < 32; ++i) records[0] = 0, records[8 + i] = (uint16_t)(memory[ping][track][(i / 2 < s ? 4 : 8) + i] >> 16);
    }
}
