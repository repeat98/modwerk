/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Development base only: one added filter type (7) that stands for Lowpass 4 (type 1; not the default type, so a
 * test can tell them apart on the sound chip), with its own names and knob names on E, F and G. */
#include <mk2/filters.h>

const struct dt2_filter dt2_test_filter = {
    .type = 7,
    .stands_for = 1,
    .strings = { "Test Filter", "TST" },
    .knobs = {
        { "Test Frequency", "TFRQ" },
        { "Test Resonance", "TRES" },
        { "Test Morph", "TMOR" },
    },
};
