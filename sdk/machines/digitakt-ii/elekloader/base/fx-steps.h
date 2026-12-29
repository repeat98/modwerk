/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_DT2_FX_STEPS_H
#define MODWERK_DT2_FX_STEPS_H

/* The selector on the DSP and in saved values is floor(word * steps / 128).
 * Above 64 steps, rounding a midpoint down can land in the previous zone.
 * Use the first representable word of a narrow zone. 0 <= zone < steps <= 128. */
static inline unsigned int fx_step_word(unsigned int zone, unsigned int steps)
{
    return (zone * 128u + (steps > 64u ? steps - 1u : 64u)) / steps;
}

#endif
