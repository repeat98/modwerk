// SPDX-License-Identifier: GPL-2.0-or-later
// Modwerk's Analog Rytm MKII base: parameters whose values a module keeps itself (the table mw_param_stores,
// include/modwerk/params.h). params.s holds the six sites; this file their logic. OS 1.74.
//
// The LFO destination list belongs to a knob only by its container index (0x40006ea8(id)), and every hidden
// record a module's list knob uses has index 0. The picker (0x40039d1c..) keeps the open list while the turned
// knob's index matches the list's, and the page's knob release (0x4003a5f2) confirms a list whose index matches the
// released knob's. So with two such knobs a turn of one moved the other's list and its YES wrote there. The base
// records which id created the list (mw_pstore_new) and gives every other id of the table index -1, which no list
// holds (mw_pstore_cidx). LFO RND 1.2.1 did the same for its own four ids.

#include <stdint.h>
#include "modwerk/params.h"

typedef int32_t (*cidx_t)(int32_t id);
#define CIDX ((cidx_t)PARAM_CIDX_AT)
#define LIST_KIND_LFO 0x600             // the LFO DST list's kind; MOD SETUP's velocity and aftertouch lists are 0x200
#define LIST_X 184                      // the list view's x (its width at +188): stock puts it flush right

extern const struct mw_param_store *const mw_param_stores[];

static int32_t list_owner = -1;         // the id the last LFO destination list was created for

static int covers(const struct mw_param_store *s, int32_t id)
{
    return id >= s->first && id <= s->last;
}

static int in_table(int32_t id)
{
    const struct mw_param_store *const *p;

    for (p = mw_param_stores; *p; p++)
        if (covers(*p, id))
            return 1;
    return 0;
}

// The setter's entry: 1 when a module took the value.
int mw_pstore_write(void *set, int32_t id, int32_t value, int32_t track)
{
    const struct mw_param_store *const *p;

    for (p = mw_param_stores; *p; p++)
        if (covers(*p, id) && (*p)->write && (*p)->write(set, id, value, track))
            return 1;
    return 0;
}

// The reader's entry: 1 with *value when a module answered.
int mw_pstore_read(void *set, int32_t id, int32_t *value)
{
    const struct mw_param_store *const *p;

    for (p = mw_param_stores; *p; p++)
        if (covers(*p, id) && (*p)->read && (*p)->read(set, id, value))
            return 1;
    return 0;
}

// The picker creating a list for id: remember whose it is.
int32_t mw_pstore_new(int32_t id)
{
    list_owner = id;
    return CIDX(id);
}

// The picker's same-list test and the knob release: an id of the table that did not create the list has no
// index any list holds.
int32_t mw_pstore_cidx(int32_t id)
{
    if (id != list_owner && in_table(id))
        return -1;
    return CIDX(id);
}

// The LFO destination list just built for the list owner: the owner's entry filters it and may move it left.
// view is the list view, v its vector of parameter ids (begin, end), kind and index the constructor's.
void mw_pstore_filter(char *view, int32_t **v, int32_t kind, int32_t index)
{
    const struct mw_param_store *const *p;
    const struct mw_param_store *s = 0;
    int32_t *r, *w;

    if (kind != LIST_KIND_LFO || list_owner < 0 || CIDX(list_owner) != index)
        return;
    for (p = mw_param_stores; *p && !s; p++)
        if (covers(*p, list_owner) && ((*p)->list || (*p)->flags))
            s = *p;
    if (!s)
        return;
    if (s->flags & MW_LIST_LEFT)
        *(int32_t *)(view + LIST_X) = 0;
    if (!s->list)
        return;
    for (r = w = v[0]; r != v[1]; r++)
        if (s->list(list_owner, CIDX(*r)))
            *w++ = *r;
    v[1] = w;
}
