// SPDX-License-Identifier: GPL-3.0-or-later
#include <mk2/machines.h>

// Three choices across the full C range. The player and three-way
// selector use the same boundaries at 43 and 85.
#define FOUR(x) x,x,x,x
#define EIGHT(x) FOUR(x),FOUR(x)
#define SIXTEEN(x) EIGHT(x),EIGHT(x)
#define FORTY(x) SIXTEEN(x),SIXTEEN(x),EIGHT(x)
#define SIDE(x) FORTY(x),x,x,x
static const char *const modes[] = {
    SIDE("BEAT"), FORTY("FLOW"), "FLOW", "FLOW", SIDE("GRAIN"), 0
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
        { 0 }, { "Mode", "MODE", modes },
        { "Hold Grain", "HOLD", hold }, { 0 },
        { "Source Bars", "BARS", bars },
    },
};
