/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Analog Four MKII core (Modwerk): parameter pages, parameter overrides and the views behind the page keys.
 *
 * The core owns the entries of stock's four page routines (page info, value, turn, value text). A module
 * contributes pointers to these records to the tables core_pages, core_params and core_view_pages (build.json:
 * data 00000000 with one abs32 relocation to the record). The core asks the entries in table order and takes the
 * first answer, then stock. A page a module adds needs an id stock does not use (stock's are 0..47) and no other
 * module uses.
 *
 * Unlike the Rytm, a page has ten knobs (A..J), and every page is a view of its own: a page key steps through a list
 * of views for each track type. A core_view_pages entry adds a view for its page after stock's on that key's list;
 * a build holds 16. A project saved on a view a later build lacks opens on MIXER. */
#ifndef ELEKLOADER_A4_PAGES_H
#define ELEKLOADER_A4_PAGES_H

#include <stdint.h>

/* A page: its id, its title and the parameter ids on knobs A..J (0 for none). From name on it is stock's own page
 * entry (0x2c bytes): page info answers &page->name. */
struct core_page {
    int32_t page;
    const char *name;
    int32_t ids[10];
};

/* The arguments of stock's value-text routine, in place: a text handler may change id and value. */
struct core_text {
    void *obj;
    int32_t id;
    int32_t value;                        /* 8.8 */
    char *buf;
};

/* What a text handler returns. */
#define CORE_TEXT_PASS 0                  /* ask the next entry, then stock */
#define CORE_TEXT_DONE 1                  /* buf holds the text */
#define CORE_TEXT_STOCK 2                 /* let stock write it, with id and value as they are now */

/* Parameter ids first..last. A function left 0 passes.
 * get: stores the value (8.8) and returns 1, or returns 0.
 * delta: a turn by delta (8.8), func 1 while FUNC is held; returns 1 when it took the turn (the core redraws the
 *        view and stock records no lock), 0 to pass.
 * text: CORE_TEXT_PASS, CORE_TEXT_DONE or CORE_TEXT_STOCK. */
struct core_param {
    int32_t first, last;
    int (*get)(int32_t id, int32_t *value);
    int (*delta)(void *view, int32_t id, int32_t delta, int32_t func);
    int (*text)(struct core_text *t);
};

/* The track types a page key's list belongs to. */
#define CORE_TRACK_ALL 0                  /* the keys every track has: MIX, PERF, ARP, NOTE */
#define CORE_TRACK_SYNTH 1                /* tracks 1..4 */
#define CORE_TRACK_FX 2
#define CORE_TRACK_CV 3

/* The page keys' codes. */
#define CORE_KEY_PERF 0x30
#define CORE_KEY_ARP 0x31
#define CORE_KEY_NOTE 0x32
#define CORE_KEY_OSC1 0x33
#define CORE_KEY_OSC2 0x34
#define CORE_KEY_FILTERS 0x35
#define CORE_KEY_AMP 0x36
#define CORE_KEY_ENV 0x37
#define CORE_KEY_LFO 0x38
#define CORE_KEY_MIX 0xb3

/* A view for a page on a page key's list. key must be one the track type's lists have (the FX track has no OSC2).
 * page is a module's own (core_pages) or a stock one. shown is 0 for always, or answers non-zero while the key may
 * step to the view; it steps over it otherwise. */
struct core_view_page {
    int32_t type;                         /* CORE_TRACK_* */
    int32_t key;                          /* CORE_KEY_* */
    int32_t page;
    int32_t (*shown)(void *view);
};

#endif
