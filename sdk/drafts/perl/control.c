/* SPDX-License-Identifier: MIT */
/* Standalone moving-cutoff comparison for the original filter/mix bench. */
#include "control.h"
static const double prewarp[129] = {
#include "cutoff.inc"
};
static int32_t nearest(double value) { return (int32_t)(value < 0 ? value - 0.5 : value + 0.5); }
void perl_coefficients(const struct perl_settings *s, uint32_t level, int32_t out[5]) {
    const bool hp = s->mode == VOL_HP || s->mode == HP || (s->mode == PERL && s->highpass);
    const uint32_t index = hp ? PERL_ONE - level : level;
    const unsigned cell = index >> 17;
    double g = prewarp[cell];
    if (cell < 128)
        g += (prewarp[cell + 1] - g) * (index & 131071) / 131072.0;
    static const double damping[] = {2, 5./3, 4./3, 1, .8, 2./3};
    const double k = damping[s->resonance];
    const double scale = 4194304.0 / (1 + g * (g + k));
    const double b = (hp ? 1 : g * g) * k * 0.5 * scale;
    out[0] = out[2] = nearest(b);
    out[1] = nearest((hp ? -2 : 2) * b);
    out[3] = nearest(2 * (1 - g * g) * scale);
    out[4] = nearest((g * (k - g) - 1) * scale);
}

struct perl_mix perl_weights(unsigned mode, uint32_t level) {
    uint32_t wet = (PERL_ONE - level) * 20;
    if (wet > PERL_ONE)
        wet = PERL_ONE;
    const uint32_t total = mode >= VOL_LP ? level >> 1 : PERL_ONE >> 1;
    const int32_t wet_gain = -(int32_t)(((uint64_t)wet * total + PERL_ONE / 2) >> 24);
    return (struct perl_mix){-(int32_t)total - wet_gain, wet_gain};
}
