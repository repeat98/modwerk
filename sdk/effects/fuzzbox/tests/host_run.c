/* Host driver for the tests: runs fx_fuzzbox over whole signals, block by block, with a knob row a block. */
#include <string.h>
#include "fx_fuzzbox.h"

int fz_size(void) { return (int)sizeof(struct fx_fuzzbox); }

/* knobs: nblocks rows of 12 values (0..127) applied before each block; state_out: the struct after the run. */
void fz_run(const float *inl, const float *inr, int nblocks, const unsigned char *knobs,
            float *outl, float *outr, void *state_out)
{
    struct fx_fuzzbox s;
    float bus[2 * FX_FUZZBOX_FRAMES];
    fx_fuzzbox_init(&s);
    for (int b = 0; b < nblocks; ++b) {
        for (int i = 0; i < 12; ++i) fx_fuzzbox_set(&s, i, knobs[12 * b + i]);
        memcpy(bus, inl + b * FX_FUZZBOX_FRAMES, sizeof(float) * FX_FUZZBOX_FRAMES);
        memcpy(bus + FX_FUZZBOX_FRAMES, inr + b * FX_FUZZBOX_FRAMES, sizeof(float) * FX_FUZZBOX_FRAMES);
        fx_fuzzbox(bus, &s);
        memcpy(outl + b * FX_FUZZBOX_FRAMES, bus, sizeof(float) * FX_FUZZBOX_FRAMES);
        memcpy(outr + b * FX_FUZZBOX_FRAMES, bus + FX_FUZZBOX_FRAMES, sizeof(float) * FX_FUZZBOX_FRAMES);
    }
    if (state_out) memcpy(state_out, &s, sizeof s);
}

/* Block-by-block access for the tests: one state, reset by fz_reset. */
static struct fx_fuzzbox step_state;
void fz_reset(void) { fx_fuzzbox_init(&step_state); }
int fz_step(float *bus, const unsigned char *knobs)
{
    for (int i = 0; i < 12; ++i) fx_fuzzbox_set(&step_state, i, knobs[i]);
    fx_fuzzbox(bus, &step_state);
    return step_state.mode;
}
float fz_run_value(int i) { return step_state.run[i]; }
float fz_tgt_value(int i) { return step_state.tgt[i]; }
int fz_fading(void) { return step_state.fading; }
float fz_env(void) { return step_state.env; }
float fz_peak(void) { return step_state.peak; }
