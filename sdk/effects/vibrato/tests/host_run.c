/* SPDX-License-Identifier: MIT
 * Host driver for the tests (ctypes): the port's functions over whole signals, and access to its state. */
#include <stdlib.h>
#include <string.h>
#include "fx_vibrato.h"

int vb_size(void) { return (int)sizeof(struct fx_vibrato); }
int vb_fs(void) { return FX_VIBRATO_FS; }
void *vb_new(void) { return calloc(1, sizeof(struct fx_vibrato)); }
void vb_free(void *s) { free(s); }
void vb_init(void *s) { fx_vibrato_init(s); }
void vb_start(void *s, const int32_t *params) { fx_vibrato_start(s, params); }
void vb_call(float *bus, void *s, const int32_t *params) { fx_vibrato_run(bus, s, params); }
void vb_call_keep(float *bus, void *s) { fx_vibrato(bus, s); }
void vb_set(void *s, int i, int v) { fx_vibrato_set(s, i, v); }

float vb_mi(void *s) { return ((struct fx_vibrato *)s)->mi; }
int vb_ei(void *s) { return ((struct fx_vibrato *)s)->ei; }
int vb_running(void *s) { return ((struct fx_vibrato *)s)->running; }
float vb_d(void *s, int ch) { return ((struct fx_vibrato *)s)->d[ch]; }
float vb_off(void *s, int ch) { return ((struct fx_vibrato *)s)->off[ch]; }
unsigned vb_noise(void *s) { return ((struct fx_vibrato *)s)->noise; }

/* ncalls calls from a fresh fx_vibrato_init; rows: 12 words a call (stock's, value << 8 | fraction). */
void vb_run(const float *inl, const float *inr, int ncalls, const int32_t *rows, float *outl, float *outr)
{
    struct fx_vibrato *s = vb_new();
    float bus[2 * FX_VIBRATO_FRAMES];
    fx_vibrato_init(s);
    for (int b = 0; b < ncalls; ++b) {
        memcpy(bus, inl + b * FX_VIBRATO_FRAMES, sizeof(float) * FX_VIBRATO_FRAMES);
        memcpy(bus + FX_VIBRATO_FRAMES, inr + b * FX_VIBRATO_FRAMES, sizeof(float) * FX_VIBRATO_FRAMES);
        fx_vibrato_run(bus, s, rows + 12 * b);
        memcpy(outl + b * FX_VIBRATO_FRAMES, bus, sizeof(float) * FX_VIBRATO_FRAMES);
        memcpy(outr + b * FX_VIBRATO_FRAMES, bus + FX_VIBRATO_FRAMES, sizeof(float) * FX_VIBRATO_FRAMES);
    }
    free(s);
}
