/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_DT2_FILTERS_H
#define MODWERK_DT2_FILTERS_H

#include <stdint.h>

/* Filter types added after the six stock ones (Multi-Mode 0, Lowpass 4 1, Equalizer 2, Comb- 3, Legacy LP/HP 4,
 * Comb+ 5). Each record names its own filter type, a fixed number from DT2_FILTER_FIRST that kits save: claim it on
 * the agent board (filter-id digitakt-ii/N) and keep it once released. Numbers have no fixed end below
 * DT2_FILTER_END; core_filters holds up to DT2_FILTER_COUNT records installed together and ends at its first null
 * entry. A kit that names a type no installed module provides loads with the stock default (0), as on the
 * official OS. */
enum {
    DT2_FILTER_FIRST = 7,
    DT2_FILTER_END = 127,
    DT2_FILTER_COUNT = 4,
};

enum {
    DT2_FILTER_NAME = 0,  /* the filter-type list and the FLTR page, as "Multi-Mode" */
    DT2_FILTER_SHORT = 1, /* up to five capitals, as "LP4" */
};

/* The three FLTR knobs a filter type names itself: E (FREQ), F and G, the stand-in type's own parameters on sound
 * slots 36, 37 and 35. Their range, value, saving, trig locks, LFO, MIDI and the values the sound chip receives are
 * the stand-in's. A null name keeps the stand-in's knob and name. */
enum {
    DT2_FILTER_KNOBS = 3,
};

struct dt2_filter_knob {
    const char *name;
    const char *label;
};

/* stands_for names the stock type (0-5) whose descriptor, knob rows and per-voice values the filter borrows. On the
 * sound chip a voice on this type runs the module's filter routine (build.sharc "filters") in place of a stock one;
 * a filter with no routine filters as its stand-in. */
struct dt2_filter {
    uint32_t type;
    uint32_t stands_for;
    const char *strings[2];
    struct dt2_filter_knob knobs[DT2_FILTER_KNOBS];
};

/* The record for a filter type, or 0 when the type is stock or no valid record names it. */
const struct dt2_filter *dt2_filter_at(uint32_t type, const struct dt2_filter *const filters[DT2_FILTER_COUNT]);

#endif
