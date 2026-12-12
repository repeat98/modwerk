/* SPDX-License-Identifier: MIT */
/* Host reference for the fixed-coefficient native spectral owner. */
#include "audio.h"
#include "sprint04/spectral_coeffs.h"

static int32_t pcm24(double x) {
    if (x >= 8388607)
        return 8388607;
    if (x <= -8388608)
        return -8388608;
    return (int32_t)(x < 0 ? x - 0.5 : x + 0.5);
}
void perl_audio(struct perl_track *t, struct perl_filter *f, int32_t pcm[2]) {
    const double gain = (double)perl_tick(t) / PERL_ONE;
    const struct perl_settings *s = &t->active;
    if (s->mode == VOL) {
        for (unsigned c = 0; c < 2; c++) pcm[c] = pcm24(pcm[c] * gain);
        return;
    }
    const unsigned hp = s->mode == HP || s->mode == VOL_HP;
    const int32_t *coef = perl_coeff[hp][s->cutoff][s->resonance];
    for (unsigned c = 0; c < 2; c++) {
        const double x = pcm[c];
        const double y = (coef[0]*x + coef[1]*f->x1[c] + coef[2]*f->x2[c]
                          + coef[3]*f->y1[c] + coef[4]*f->y2[c]) / 4194304.0;
        f->x2[c] = f->x1[c];
        f->x1[c] = x;
        f->y2[c] = f->y1[c];
        f->y1[c] = y;
        const double mixed = gain*x + (1-gain)*y;
        pcm[c] = pcm24(s->mode >= VOL_LP ? mixed*gain : mixed);
    }
}
