/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Analog Four MKII core (Modwerk): fields modules keep with the unit's own data.
 *
 * A module declares each field in build.json (name, scope, bits), for example
 * {"sym": "my_accent", "scope": "track", "bits": 4}, and names it in C with STORE_FIELD(my_accent). The site's
 * linker places it from the build's lockfile and defines the field's symbol as an absolute value, its descriptor:
 * the scope in bits 28..31, the width (1..32) in bits 22..27 and the first bit in bits 0..21, bits counted from the
 * most significant one. STORE(my_accent) is that descriptor, for core_store_get and core_store_set. A field reads 0
 * in a new project, when the stored data was written by another layout, and after its scope was reset.
 *
 *   scope    item              index          room per item
 *   sound    the live sound    unused         32 bits
 *   kit      the live kit      unused         128 bits
 *   global   unused (0)        slot 0..3      64 bits
 *   track    the live pattern  track 0..5     as the build's split gives
 *   pattern  the live pattern  unused         as the build's split gives
 *   project  unused (0)        unused         what the split leaves
 *
 * Both calls mask interrupts for the whole access, so the UI, an event handler and the audio interrupt may all use
 * them. An ev_project handler, void f(int how, unsigned dropped), runs after CREATE NEW or the project reset (how
 * CORE_PROJECT_NEW) and after every project load, at boot too (how CORE_PROJECT_LOADED): dropped has
 * STORE_DROPPED(scope) set for each of the global, track, pattern and project scopes that came in as zeros. */
#ifndef ELEKLOADER_A4_STORE_H
#define ELEKLOADER_A4_STORE_H

#define STORE_FIELD(sym) extern char sym[]
#define STORE(sym) ((unsigned)(sym))
#define STORE_SCOPE(f) ((f) >> 28)
#define STORE_BITS(f) ((f) >> 22 & 63)
#define STORE_OFFSET(f) ((f) & 0x3fffff)

#define STORE_SOUND 1
#define STORE_KIT 2
#define STORE_GLOBAL 3
#define STORE_TRACK 4
#define STORE_PATTERN 5
#define STORE_PROJECT 6

#define CORE_PROJECT_NEW 0
#define CORE_PROJECT_LOADED 1
#define STORE_DROPPED(scope) (1u << (scope))

unsigned core_store_get(unsigned field, void *item, int index);
void core_store_set(unsigned field, void *item, int index, unsigned value);

#endif
