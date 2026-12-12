/* SPDX-License-Identifier: MIT */
#ifndef PERL_CONTROL_H
#define PERL_CONTROL_H
#include "perl.h"
struct perl_mix {
    int32_t dry, wet;
};
void perl_coefficients(const struct perl_settings *, uint32_t level, int32_t out[5]);
struct perl_mix perl_weights(unsigned mode, uint32_t level);
#endif
