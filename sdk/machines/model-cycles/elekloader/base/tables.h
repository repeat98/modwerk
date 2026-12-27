/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: where a table's records come from (events.json, tables 6 to 9).
 *
 * A module reaches a table two ways, and the base reads both, in this order:
 * - linked into the build: elekloader links every contribution to the table's collection (base.json `collections`)
 *   into a list named as the table, ended by a zero entry. These records are in the flashed image and stay through a
 *   power cycle; this is how the site's builds carry a module.
 * - loaded over USB: the runtime loader's row for the table (runtime_events.h), filled while a package is on trial or
 *   kept, gone at the next power cycle.
 * A record linked into the build comes first, so it wins where the first record counts (a machine's slot, the sound
 * word); a runtime package can add to it but not take its place. */
#ifndef MODWERK_MC_TABLES_H
#define MODWERK_MC_TABLES_H
#include <stdint.h>
#include "loader.h"

#ifdef MODWERK_HOST
/* machines.c holds the host's stand-ins, set by a test; 0 is an empty list. */
extern const uintptr_t *mw_test_linked[4];
extern const uintptr_t mw_test_no_records[1];
#define MW_TEST_LIST(i) (mw_test_linked[i] ? mw_test_linked[i] : mw_test_no_records)
#define MW_LINKED_MACHINES MW_TEST_LIST(0)
#define MW_LINKED_SWITCHES MW_TEST_LIST(1)
#define MW_LINKED_VOICE_HOOKS MW_TEST_LIST(2)
#define MW_LINKED_SOUND_WORD MW_TEST_LIST(3)
#else
/* The linker names each list after its table; C reaches them under names of their own, since mc/machine.h already
 * has a function mw_machine_switches. */
extern const uintptr_t mw_linked_machines[] __asm__("mw_machines");
extern const uintptr_t mw_linked_switches[] __asm__("mw_machine_switches");
extern const uintptr_t mw_linked_voice_hooks[] __asm__("mw_voice_hooks");
extern const uintptr_t mw_linked_sound_word[] __asm__("mw_sound_word");
#define MW_LINKED_MACHINES mw_linked_machines
#define MW_LINKED_SWITCHES mw_linked_switches
#define MW_LINKED_VOICE_HOOKS mw_linked_voice_hooks
#define MW_LINKED_SOUND_WORD mw_linked_sound_word
#endif

/* for each record of a table: `row` walks the linked list, then the loader's row `index` (a runtime_events.h index
 * less RUNTIME_EVENTS). The body may return; it must not break out of both lists. */
#define MW_FOR_RECORDS(row, linked, index)                                                                          \
    for (unsigned mw_list_ = 0; mw_list_ < 2; mw_list_++)                                                         \
        for (const uintptr_t volatile *row = mw_list_ ? (const uintptr_t volatile *)modwerk_runtime_event_row[index] \
                                                      : (const uintptr_t volatile *)(linked);                      \
             *row; ++row)

#endif
