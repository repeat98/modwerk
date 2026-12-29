/* Host driver for the tests (ctypes): fx_fet76 over whole signals, block by block, a parameter row a block.
 * The host runs with x86's flush-to-zero and denormals-are-zero on, as the SHARC treats subnormals as zero. */
#include <string.h>
#include <xmmintrin.h>
#include "fx_fet76.h"

int ft_size(void) { return (int)sizeof(struct fx_fet76); }
int ft_frames(void) { return FX_FET76_FRAMES; }

static int ftz_on = 1;
void ft_ftz(int on) { ftz_on = on; }   /* 0: IEEE subnormals, to test that none appears */
static void ftz(void)
{
    unsigned int m = _mm_getcsr();
    _mm_setcsr(ftz_on ? (m | 0x8040) : (m & ~0x8040u));
}

/* words: nblocks rows of 16 int32 (or one row if per_block is 0). state_out: 4 floats after the run. */
void ft_run(const float *inl, const float *inr, int nblocks, const int32_t *words, int per_block,
            float *outl, float *outr, float *state_out)
{
    struct fx_fet76 s;
    float bus[2 * FX_FET76_FRAMES];
    ftz();
    fx_fet76_init(&s, words);
    for (int b = 0; b < nblocks; ++b) {
        memcpy(bus, inl + b * FX_FET76_FRAMES, sizeof(float) * FX_FET76_FRAMES);
        memcpy(bus + FX_FET76_FRAMES, inr + b * FX_FET76_FRAMES, sizeof(float) * FX_FET76_FRAMES);
        fx_fet76(bus, &s, words ? words + (per_block ? 16 * b : 0) : 0);
        memcpy(outl + b * FX_FET76_FRAMES, bus, sizeof(float) * FX_FET76_FRAMES);
        memcpy(outr + b * FX_FET76_FRAMES, bus + FX_FET76_FRAMES, sizeof(float) * FX_FET76_FRAMES);
    }
    if (state_out) memcpy(state_out, &s, sizeof s);
}
