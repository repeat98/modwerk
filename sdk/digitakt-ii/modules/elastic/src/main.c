// SPDX-License-Identifier: GPL-3.0-or-later
#include <mk2/machines.h>

// SAMPLE supplies its normal TRIG, PLAY, STRT, LEN, TUNE, SAMP and LEV behaviour.
// The dormant crossfade parameter and the loop position become RATE and BARS.
// Zero in both inherited slots is a one-bar loop at normal speed.
#define FOUR(x) x,x,x,x
#define SIXTEEN(x) FOUR(x),FOUR(x),FOUR(x),FOUR(x)
#define BAND(x) SIXTEEN(x),SIXTEEN(x)
static const char *const speeds[] = { BAND("1x"), BAND("1/2"), BAND("2x"), BAND("1/4"), 0 };
static const char *const bars[] = { BAND("1"), BAND("2"), BAND("4"), BAND("8"), 0 };

const struct dt2_machine elastic_machine = {
    .type = 9,
    .stands_for = 0,
    .strings = { "Elastic", "ELAS", 0 },
    .knobs = {
        { 0 }, { "Playback Rate", "RATE", speeds }, { 0 }, { 0 },
        { "Source Bars", "BARS", bars },
    },
};
