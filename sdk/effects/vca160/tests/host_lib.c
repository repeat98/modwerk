/* Host driver for the tests (ctypes): runs fx_vca160 over whole signals, block by block, a 16-word row a block, as
 * the dispatcher calls it: init with the first row, then the effect with each block's row. */
#include <string.h>
#include "fx_vca160.h"

int vc_size(void) { return (int)sizeof(struct fx_vca160); }
int vc_fs(void) { return FX_VCA160_FS; }

/* rows: nblocks x 16 words. s_out: the detector state after each block (or 0). state_out: the struct at the end. */
void vc_run(const float *inl, const float *inr, int nblocks, const int32_t *rows, float *outl, float *outr,
            float *s_out, void *state_out)
{
    struct fx_vca160 st;
    float bus[2 * FX_VCA160_FRAMES];
    memset(&st, 0xa5, sizeof st);               /* garbage before init: init must set everything it reads */
    fx_vca160_init(&st, rows);
    for (int b = 0; b < nblocks; ++b) {
        memcpy(bus, inl + b * FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
        memcpy(bus + FX_VCA160_FRAMES, inr + b * FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
        fx_vca160(bus, &st, rows + FX_VCA160_WORDS * b);
        memcpy(outl + b * FX_VCA160_FRAMES, bus, sizeof(float) * FX_VCA160_FRAMES);
        memcpy(outr + b * FX_VCA160_FRAMES, bus + FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
        if (s_out) s_out[b] = st.s;
    }
    if (state_out) memcpy(state_out, &st, sizeof st);
}

/* The 0..127 interface: values (nblocks x 12) through fx_vca160_set before each block, params 0. */
void vc_run_set(const float *inl, const float *inr, int nblocks, const unsigned char *knobs, float *outl, float *outr)
{
    struct fx_vca160 st;
    float bus[2 * FX_VCA160_FRAMES];
    fx_vca160_init(&st, 0);
    for (int b = 0; b < nblocks; ++b) {
        for (int i = 0; i < 12; ++i) fx_vca160_set(&st, i, knobs[12 * b + i]);
        memcpy(bus, inl + b * FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
        memcpy(bus + FX_VCA160_FRAMES, inr + b * FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
        fx_vca160(bus, &st, 0);
        memcpy(outl + b * FX_VCA160_FRAMES, bus, sizeof(float) * FX_VCA160_FRAMES);
        memcpy(outr + b * FX_VCA160_FRAMES, bus + FX_VCA160_FRAMES, sizeof(float) * FX_VCA160_FRAMES);
    }
}
