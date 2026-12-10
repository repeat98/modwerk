/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Filter types added after the six stock ones (OS 1.17). The design follows the machine list (machines.c,
 * machine-knobs.c): an added filter answers every per-type lookup as the stock type it stands for, except for its
 * names and its knob names, and kits keep it only while its module is installed. The sites are in filters-entry.s
 * and the proposal (docs/verification/2026-11-25-digitakt-ii-filter-types.md). */
#include <mk2/filters.h>

extern const struct dt2_filter *const core_filters[DT2_FILTER_COUNT];

#define STOCK_FILTERS 6u

const struct dt2_filter *dt2_filter_at(uint32_t type, const struct dt2_filter *const filters[DT2_FILTER_COUNT])
{
    if (type < DT2_FILTER_FIRST || type >= DT2_FILTER_END) {
        return 0;
    }
    for (uint32_t i = 0; i < DT2_FILTER_COUNT && filters[i]; ++i) {
        const struct dt2_filter *filter = filters[i];
        if (filter->type == type) {
            return filter->stands_for < STOCK_FILTERS ? filter : 0;
        }
    }
    return 0;
}

/* The stock type an added filter borrows, or -1 for a stock type or an unregistered one. */
int32_t core_filter_stands_for(uint32_t type)
{
    const struct dt2_filter *filter = dt2_filter_at(type, core_filters);
    return filter ? (int32_t)filter->stands_for : -1;
}

/* A sound's stored filter type as a load keeps it: stock types and 0xff as stock does, an added type whose module is
 * installed, and the stock default (0) for anything else, as the official OS does. */
uint32_t core_filter_kit_type(uint32_t stored)
{
    uint32_t type = stored & 0xff;
    if ((uint8_t)(type + 1) < STOCK_FILTERS + 1) {
        return type;
    }
    return dt2_filter_at(type, core_filters) ? type : 0;
}

/* The filter-type list: the stock getter (0x40052c98) fills a vector of filter types ({begin, end, capacity}) from a
 * static list of the six in menu order; the base appends the added types after them. The stock buffer it replaces is
 * a few words and is not freed. */
struct type_vector {
    uint32_t *begin, *end, *capacity;
};

extern void *OP_NEW(uint32_t size);

void core_filter_list_extend(struct type_vector *list)
{
    uint32_t added = 0;
    for (uint32_t i = 0; i < DT2_FILTER_COUNT && core_filters[i]; ++i) {
        added += dt2_filter_at(core_filters[i]->type, core_filters) != 0;
    }
    if (!added || !list || !list->begin) {
        return;
    }
    uint32_t count = (uint32_t)(list->end - list->begin);
    uint32_t *types = OP_NEW((count + added) * sizeof(uint32_t));
    if (!types) {
        return;
    }
    for (uint32_t i = 0; i < count; ++i) {
        types[i] = list->begin[i];
    }
    uint32_t next = count;
    for (uint32_t i = 0; i < DT2_FILTER_COUNT && core_filters[i] && next < count + added; ++i) {
        if (dt2_filter_at(core_filters[i]->type, core_filters)) {
            types[next++] = core_filters[i]->type;
        }
    }
    list->begin = types;
    list->end = types + next;
    list->capacity = list->end;
}

/* One of a filter's strings (DT2_FILTER_NAME or _SHORT); call only for a type core_filter_stands_for answers. */
const char *core_filter_string(uint32_t type, uint32_t field)
{
    const struct dt2_filter *filter = dt2_filter_at(type, core_filters);
    return filter && field <= DT2_FILTER_SHORT ? filter->strings[field] : 0;
}

/* Knob names. A filter descriptor holds, like a machine's, a name, a label and eight parameter codes for knobs A-H;
 * on the FLTR page E, F and G are the type's own knobs (sound slots 36, 37, 35). An added filter's descriptor is its
 * stand-in's; when a page asks for it, the base points those rows' names at the filter's knob names, and back when
 * it asks for any other type, as machine-knobs.c does for machines. */
#define PARAMS ((uint32_t *)0x4020f59cu) /* 275 rows of 0x3c bytes */
#define PARAM_ROWS 275u
#define ROW_WORDS 15u
#define ROW_NAME 10u  /* +0x28 */
#define ROW_SHORT 12u /* +0x30 */

static const uint8_t KNOB_POSITION[DT2_FILTER_KNOBS] = { 4, 5, 6 };

extern const uint32_t *core_stock_filter_descriptor(uint32_t type);

static uint32_t descriptors[DT2_FILTER_COUNT][11];
static uint32_t built_type[DT2_FILTER_COUNT];

const uint32_t *core_filter_descriptor(uint32_t type)
{
    const struct dt2_filter *filter = dt2_filter_at(type, core_filters);
    if (!filter) {
        return 0;
    }
    uint32_t n = 0;
    while (n < DT2_FILTER_COUNT && core_filters[n] != filter) {
        ++n;
    }
    if (n == DT2_FILTER_COUNT) {
        return 0;
    }
    if (built_type[n] != type) {
        const uint32_t *stock = core_stock_filter_descriptor(filter->stands_for);
        for (uint32_t w = 0; w < 11; ++w) {
            descriptors[n][w] = stock[w];
        }
        built_type[n] = type;
    }
    return descriptors[n];
}

static struct { uint32_t code, name, shortname; } saved[DT2_FILTER_KNOBS];
static uint32_t saved_count;
static uint32_t shown; /* the added type whose names the rows carry, 0 for none */

static void restore(void)
{
    for (uint32_t i = 0; i < saved_count; ++i) {
        uint32_t *row = &PARAMS[saved[i].code * ROW_WORDS];
        row[ROW_NAME] = saved[i].name;
        row[ROW_SHORT] = saved[i].shortname;
    }
    saved_count = 0;
    shown = 0;
}

/* Called by the filter descriptor lookup (filters-entry.s) for every type it is asked for. */
void core_filter_knob_names(uint32_t type)
{
    const struct dt2_filter *filter = dt2_filter_at(type, core_filters);
    if ((filter ? type : 0) == shown) {
        return;
    }
    restore();
    if (filter) {
        const uint32_t *descriptor = core_filter_descriptor(type);
        for (uint32_t knob = 0; descriptor && knob < DT2_FILTER_KNOBS; ++knob) {
            const struct dt2_filter_knob *k = &filter->knobs[knob];
            uint32_t code = descriptor[2 + KNOB_POSITION[knob]];
            if (!k->name || !code || code >= PARAM_ROWS) {
                continue;
            }
            uint32_t *row = &PARAMS[code * ROW_WORDS];
            saved[saved_count].code = code;
            saved[saved_count].name = row[ROW_NAME];
            saved[saved_count].shortname = row[ROW_SHORT];
            ++saved_count;
            row[ROW_NAME] = (uint32_t)k->name;
            row[ROW_SHORT] = (uint32_t)(k->label ? k->label : k->name);
        }
        shown = type;
    }
}
