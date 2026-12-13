/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Modwerk's Analog Rytm MKII base: parameters whose values a module keeps itself.
 *
 * A module that shows its settings on hidden parameter records (core_pages, core_params) keeps their values in its
 * own storage, not in the sound's parameter words. Stock still reads and writes those ids through its parameter set
 * (the reader 0x400a8e66, the setter 0x400a906c): the destination list reads where its cursor starts and writes the
 * chosen entry on YES, and MIDI sets values the same way. The base owns both and asks the table mw_param_stores
 * first, in table order, the first answer winning (build.json:
 * {"to": "mw_param_stores", "order": 50, "data": "00000000", "relocs": [[0, "abs32", "sym:my_store", 0]]}).
 *
 * A knob opens stock's LFO destination list when its ROM record (0x401bfbc8 + 52 x id) has the list flag
 * 0x00010000 at +0x24 and container index 0 at +0x04, as LFO DST's record has the flag. Several modules' knobs share
 * that index, so the base remembers which knob opened the list: turning or releasing another of the table's ids
 * never moves or confirms it, and YES writes only to the knob that opened it.
 *
 * read:  the value in 8.8 into *value, 1 when answered. A list knob answers its destination's container index
 *        shifted up by 8, which the list's cursor starts on.
 * write: a value in 8.8 for id (from the list: the chosen destination's container index shifted up by 8), on the
 *        UI or MIDI task; 1 when taken, and stock then stores nothing.
 * list:  optional; the LFO destination list opened by id keeps a destination when it returns 1 for the
 *        destination's container index. 0 keeps stock's whole list.
 * flags: MW_LIST_LEFT puts the list against the screen's left edge (a knob on the page's left half).
 * A function left 0 passes. */
#ifndef MODWERK_PARAMS_H
#define MODWERK_PARAMS_H

#include <stdint.h>

#define MW_LIST_LEFT 1

struct mw_param_store {
    int32_t first, last;
    int (*read)(void *set, int32_t id, int32_t *value);
    int (*write)(void *set, int32_t id, int32_t value, int32_t track);
    int (*list)(int32_t id, int32_t index);
    uint32_t flags;
};

#endif
