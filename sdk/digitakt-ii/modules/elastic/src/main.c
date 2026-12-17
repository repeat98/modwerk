// SPDX-License-Identifier: GPL-3.0-or-later
#include <mk2/machines.h>

// C is the unused crossfade slot. Keep the four 32-value RATE banks
// and their lock positions. Choose a stretch within each bank.
#define FOUR(x) x,x,x,x
#define EIGHT(x) FOUR(x),FOUR(x)
#define SIXTEEN(x) EIGHT(x),EIGHT(x)
#define BAND(x) EIGHT(x),EIGHT(x),EIGHT(x),EIGHT(x)
#define BANK(b,f,g,s,m,l) EIGHT(b),EIGHT(f),FOUR(g),FOUR(s),FOUR(m),FOUR(l)
static const char *const modes[] = {
    BANK("BEAT", "FLOW", "GRAIN", "G24", "G64", "G112"),
    BANK("B1/2", "F1/2", "G1/2", "S1/2", "M1/2", "L1/2"),
    BANK("B2x",  "F2x",  "G2x",  "S2x",  "M2x",  "L2x"),
    BANK("B1/4", "F1/4", "G1/4", "S1/4", "M1/4", "L1/4"), 0
};
// E uses SAMPLE's 0..120 range. Each group matches hold_lengths in
// the player. A partial turn below 1 stays off.
static const char *const hold[] = {
    "OFF", EIGHT("2.7ms"), FOUR("2.7ms"), "2.7ms", "2.7ms", "2.7ms",
    SIXTEEN("5.3ms"), SIXTEEN("11ms"), SIXTEEN("16ms"),
    SIXTEEN("21ms"), SIXTEEN("32ms"), SIXTEEN("43ms"),
    EIGHT("64ms"), "64ms", 0
};
static const char *const bars[] = { BAND("1"), BAND("2"), BAND("4"), BAND("8"), 0 };

const struct dt2_machine elastic_machine = {
    .type = 9,
    .stands_for = 0,
    .strings = { "Elastic", "ELAS", 0 },
    .knobs = {
        { 0 }, { "Mode and Rate", "MODE", modes },
        { "Hold Grain", "HOLD", hold }, { 0 },
        { "Source Bars", "BARS", bars },
    },
};
