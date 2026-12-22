/* SPDX-License-Identifier: MIT: the base's write lease, always granted unless `refuse` says so. */
struct mw_controller_write_lease { unsigned taken; };
static volatile unsigned refuse;
static __attribute__((noinline)) int modwerk_controller_write_begin(uintptr_t who, unsigned feature, struct mw_controller_write_lease *l)
{ return l->taken = who && feature && !refuse; }
static __attribute__((noinline)) void modwerk_controller_write_end(struct mw_controller_write_lease *l) { l->taken = 0; }
