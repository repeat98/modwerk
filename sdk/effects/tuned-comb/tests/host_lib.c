/* Host build of fx_tuned_comb as a shared library for the Python tests (ctypes).
 * tc_render: nb blocks of a stereo signal (left[], right[], nb * 32 each) with a row of 16 parameter words a
 * block (params, nb * 16; null: fx_tuned_comb's own defaults), into outl/outr, and the block's L, b, g into trace
 * (nb * 3) when given. init_at: blocks at which fx_tuned_comb_init runs again (-1 ends the list). */
#include <stdlib.h>
#include <string.h>
#include "fx_tuned_comb.h"

int tc_size(void)
{
    return (int)sizeof(struct fx_tuned_comb);
}

int tc_render(const float *left, const float *right, int nb, const int32_t *params, float *outl, float *outr,
              float *trace, const int *init_at)
{
    struct fx_tuned_comb *s = malloc(sizeof *s);
    float bus[2 * FX_TUNED_COMB_FRAMES];
    if (!s)
        return -1;
    memset(s, 0x5a, sizeof *s);         /* init must set everything it reads */
    fx_tuned_comb_init(s, params);
    for (int b = 0; b < nb; ++b) {
        for (const int *k = init_at; k && *k >= 0; ++k)
            if (*k == b)
                fx_tuned_comb_init(s, params ? params + 16 * b : 0);
        memcpy(bus, left + FX_TUNED_COMB_FRAMES * b, sizeof(float) * FX_TUNED_COMB_FRAMES);
        memcpy(bus + FX_TUNED_COMB_FRAMES, right + FX_TUNED_COMB_FRAMES * b, sizeof(float) * FX_TUNED_COMB_FRAMES);
        fx_tuned_comb(bus, s, params ? params + 16 * b : 0);
        memcpy(outl + FX_TUNED_COMB_FRAMES * b, bus, sizeof(float) * FX_TUNED_COMB_FRAMES);
        memcpy(outr + FX_TUNED_COMB_FRAMES * b, bus + FX_TUNED_COMB_FRAMES, sizeof(float) * FX_TUNED_COMB_FRAMES);
        if (trace) {
            trace[3 * b] = s->L;
            trace[3 * b + 1] = s->b;
            trace[3 * b + 2] = s->g;
        }
    }
    free(s);
    return 0;
}

/* the state after a render's last block, for the silence check: the largest |word| in the lines and the
 * lowpass and DC states */
float tc_render_state(const float *left, const float *right, int nb, const int32_t *params, float *outl,
                      float *outr)
{
    struct fx_tuned_comb *s = malloc(sizeof *s);
    float bus[2 * FX_TUNED_COMB_FRAMES];
    float big = 0.0f;
    fx_tuned_comb_init(s, params);
    for (int b = 0; b < nb; ++b) {
        memcpy(bus, left + FX_TUNED_COMB_FRAMES * b, sizeof(float) * FX_TUNED_COMB_FRAMES);
        memcpy(bus + FX_TUNED_COMB_FRAMES, right + FX_TUNED_COMB_FRAMES * b, sizeof(float) * FX_TUNED_COMB_FRAMES);
        fx_tuned_comb(bus, s, params ? params + 16 * b : 0);
        memcpy(outl + FX_TUNED_COMB_FRAMES * b, bus, sizeof(float) * FX_TUNED_COMB_FRAMES);
        memcpy(outr + FX_TUNED_COMB_FRAMES * b, bus + FX_TUNED_COMB_FRAMES, sizeof(float) * FX_TUNED_COMB_FRAMES);
    }
    for (int c = 0; c < 2; ++c)
        for (int i = 0; i < FX_TUNED_COMB_STRIDE; ++i) {
            float v = s->line[c][i] < 0 ? -s->line[c][i] : s->line[c][i];
            if (v > big || v != v)
                big = v;
        }
    float st[4] = { s->y[0], s->y[1], s->dc[0], s->dc[1] };
    for (int i = 0; i < 4; ++i) {
        float v = st[i] < 0 ? -st[i] : st[i];
        if (v > big || v != v)
            big = v;
    }
    free(s);
    return big;
}
