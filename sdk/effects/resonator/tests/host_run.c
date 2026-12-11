/* Host driver for the tests (ctypes): runs fx_resonator over whole signals, a 16-word param row a block. */
#include <string.h>
#include "fx_resonator.h"

int rz_size(void) { return (int)sizeof(struct fx_resonator); }

/* rows: nblocks x 16 param words; state_out (optional): the struct after the run. A fresh state per call. */
void rz_run(const float *inl, const float *inr, int nblocks, const int32_t *rows,
            float *outl, float *outr, void *state_out)
{
    struct fx_resonator s;
    float bus[2 * FX_RESONATOR_FRAMES];
    memset(&s, 0x5a, sizeof s);                 /* init must not depend on what was there */
    fx_resonator_init(&s, rows);
    for (int b = 0; b < nblocks; ++b) {
        memcpy(bus, inl + b * FX_RESONATOR_FRAMES, sizeof(float) * FX_RESONATOR_FRAMES);
        memcpy(bus + FX_RESONATOR_FRAMES, inr + b * FX_RESONATOR_FRAMES, sizeof(float) * FX_RESONATOR_FRAMES);
        fx_resonator(bus, &s, rows + 16 * b);
        memcpy(outl + b * FX_RESONATOR_FRAMES, bus, sizeof(float) * FX_RESONATOR_FRAMES);
        memcpy(outr + b * FX_RESONATOR_FRAMES, bus + FX_RESONATOR_FRAMES, sizeof(float) * FX_RESONATOR_FRAMES);
    }
    if (state_out) memcpy(state_out, &s, sizeof s);
}

/* The tuning the C makes of one param row (fresh state, one silent block): out = 8 x (c, s, g). */
void rz_coefs(const int32_t *row, float *out)
{
    struct fx_resonator s;
    float bus[2 * FX_RESONATOR_FRAMES];
    memset(bus, 0, sizeof bus);
    fx_resonator_init(&s, row);
    fx_resonator(bus, &s, row);
    for (int m = 0; m < FX_RESONATOR_MODES; ++m) {
        out[3 * m] = s.m[m].c;
        out[3 * m + 1] = s.m[m].s;
        out[3 * m + 2] = s.m[m].g;
    }
}
