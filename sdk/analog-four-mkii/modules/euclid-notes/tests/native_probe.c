/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Emulator-only UI-call probe, never part of the module build. The local
 * harness redirects one stock NOTE-edit call to this entry in emulator RAM.
 * Its result mailbox also lives only in emulator RAM. */
#include "stock_a4.h"
__attribute__((section(".probe_entry")))
void en_native_probe(void *track, int step, int note)
{
    volatile uint32_t *result = (volatile uint32_t *)0x47bff000u;
    en_a4_selection s, stale;
    result[0] = 0;
    if (!en_a4_selected(&s) || s.track != track) return;
    result[1] = s.index;
    result[2] = (uint32_t)s.track;
    result[3] = (uint32_t)note;
    if (!en_a4_set_note(&s, (unsigned)step, (unsigned)note)) return;
    if (!en_a4_set_velocity(&s, (unsigned)step, 91)) return;
    if (en_a4_set_note(&s, 64, 60) || en_a4_set_note(&s, 0, 128)
        || en_a4_set_velocity(&s, 0, 0) || en_a4_set_velocity(&s, 0, 128)) return;
    stale.pattern = s.pattern;
    stale.track = s.track;
    stale.index = s.index ^ 1;
    if (en_a4_set_note(&stale, 0, 60)) return;
    result[0] = 0x45554e31u;
}
