/* SPDX-License-Identifier: MIT */
#ifndef MODWERK_MACHINE_CONTRIBUTORS_H
#define MODWERK_MACHINE_CONTRIBUTORS_H
#include "loader.h"
#include "machine_lifetime.h"
/* A retirement's answers: the analog-bd lane's MW_AB_RESTORE_* values. */
enum { MACHINE_RETIRE_CLEAR = 0, MACHINE_RETIRE_PLANNED = 1, MACHINE_RETIRE_UNKNOWN = 2, MACHINE_RETIRE_PARTIAL = 3 };
/* A base-carried conversion of one machine's tracks in every known Part copy, by Part signature: check is
 * read-only (PREPARE), retire converts (SWITCH, no task running). */
struct machine_retirement { uint8_t sig[2], lo, hi; int (*check)(void); int (*retire)(void); };
/* The package's ot_machines record (struct modwerk_machine, raw bytes: its signature at +4..+7), or 0. */
const uint8_t *machine_contribution(const struct runtime_dsp *);
/* Validate incoming fixed records before the board's ordinary-package fast path. PREPARE sees image offsets;
 * SWITCH sees relocated pointers. START must belong to the same package's descriptor and initialized image.
 * The SDK separately checks ELF function/code provenance during building; this flat image has no section map. */
int machine_contributor_validate(const struct runtime_dsp *, unsigned operation);
const struct machine_retirement *machine_retirement(const uint8_t *record);
/* Machine lock held. RUNTIME_OK, RUNTIME_IN_USE while the leaving machine is still held; sets to->foreign_roots
 * for a contributor. read_ui sees the outgoing sites as restored. read_part sees live Part data. */
/* What holds a leaving contributed machine (`old` its ot_machines record, `from` its package), MACHINE_HELD_* bits, 0
 * none: the check machine_contributor_admission refuses on as RUNTIME_IN_USE, so IN USE (ep0.c) reports exactly what
 * the refusal would be. `where` 0 stops at the first hold, as the admission does; else every Part copy is read and
 * where[copy * 4 + part] gets the tracks that keep it (machine_part_signature_where). A base retirement (Analog BD's)
 * converts its Parts, so only a check that cannot plan holds it, and nowhere to name (UNPLACED). */
enum { MACHINE_HELD_PARTS = 2, MACHINE_HELD_PAGE = 4, MACHINE_HELD_UNPLACED = 8 }; /* in_use.h IN_USE_HELD_*'s values */
unsigned machine_contributor_held(const uint8_t *old, const struct runtime_dsp *from, machine_memory_read read_ui,
                                  machine_memory_read read_part, void *context, uint32_t bank, unsigned operation, uint8_t where[8]);
/* IN USE's board half (machine_admission_runtime.c): MACHINE_HELD_* bits for a change of the live `from`, its removal
 * or its replacement by the same module; *refusal the admission's first refusal among them (0, RUNTIME_IN_USE or
 * RUNTIME_UI_OPEN). Stable lock held. */
struct runtime_context;
unsigned modwerk_machine_holds(const struct runtime_dsp *from, int removed, const struct runtime_context *context,
                                uint8_t where[8], unsigned *refusal);
int machine_contributor_admission(const struct runtime_dsp *from, struct runtime_dsp *to,
                                  machine_memory_read read_ui, machine_memory_read read_part, void *context, uint32_t bank, unsigned operation);
#endif
