// SPDX-License-Identifier: GPL-3.0-or-later
#include <mk2/machines.h>

// C is the unused crossfade slot. Keep the four 32-value RATE banks
// and their lock positions. Choose a stretch within each bank.
#define FOUR(x) x,x,x,x
#define EIGHT(x) FOUR(x),FOUR(x)
#define SIXTEEN(x) EIGHT(x),EIGHT(x)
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
static const char *const bars[] = {
    FOUR("AUTO"), FOUR("/2"), FOUR("X2"),
    "1/4", "1/4", "1/2", "1/2", "3/4", "3/4",
    "1", "1", "2", "2", "3", "3", "4", "4", "5", "5", "6", "6", "7", "7", "8", "8",
    "9", "9", "10", "10", "11", "11", "12", "12", "13", "13", "14", "14", "15", "15", "16", "16",
    "17", "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32",
    "33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47", "48",
    "49", "50", "51", "52", "53", "54", "55", "56", "57", "58", "59", "60", "61", "62", "63", "64",
    "66", "68", "70", "72", "74", "76", "78", "80", "82", "84", "86", "88", "90", "92", "94", "96",
    "100", "104", "108", "112", "116", "120", "128", 0
};

const struct dt2_machine elastic_machine = {
    .type = 9,
    .stands_for = 0,
    .strings = { "LOOP", "LOOP", 0 },
    .knobs = {
        { 0 }, { "Mode and Rate", "MODE", modes },
        { "Hold Grain", "HOLD", hold }, { 0 },
        { "Source Bars", "BARS", bars },
    },
};
