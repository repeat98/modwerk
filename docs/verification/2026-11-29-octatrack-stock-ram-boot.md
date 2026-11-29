# Octatrack: the official OS started from RAM by a base (dual boot, Stage 1)

29 November 2026, the owner's MKII, the development project (scrap), bank A Part 1. Plan:
[OCTATRACK_TWO_SLOT_BASE.md](../OCTATRACK_TWO_SLOT_BASE.md#dual-boot-a-stock-os-choice-at-startup-planned-not-built).

**Before.** Flashed base 0.8.4 (`34fe3dd9`), two slots, running slot A, both confirmed (generations 2 and 1).
Module set: Midiverb I/II at handle 10, card set 1, 1 saved, 1 live.

**Run.** `npm run device -- boot --stock OCTATRACK_OS1.40C.bin` from the flashed base. It staged the official MAIN
(1,112,560 bytes), and the base armed the boot and restarted. No Modwerk link came back within 60 s; the unit then
offered only Elektron's own USB interface (mass storage). The owner saw the official OS start, and it answered
the panel. Nothing was saved or edited on stock, and nothing was written to flash.

**After the owner's power cycle.** The flashed base `34fe3dd9` was back. SLOTS were byte for byte the same as before,
the inventory and the saved set were identical, MODULES LOADED showed on the same Part, and there were no refusals.

**Observed, not explained.** The owner saw two startups: Elektron's own logo at the restart (stock ran), then
Modwerk's after his power cycle, which he recalls as one. Yet the base's log shows two starts after the stock session, boots 1246
and 1247. Only 1247 has a `brake` entry, as several earlier starts do; 1246 restored the set at +5 s. So the base
started once more than the owner's cycle accounts for, and the log names no reason. Crash record 13 and stall
record 64 are in the log, and this run does not show whether either is new. Stage 1b reads the boot number
before arming and again at once after the cycle to place the extra start.

**Not checked in this run.** What SYSTEM showed as the OS version under the stub's header at `0x4004`. Whether
stock kept bank A's Parts or refused the restore (every Part STATIC). The card's working files before and after.
These are Stage 1b, together with the module-bank test.

**What it means.** A base can hand the unit to the official OS for one session and get it back after a power
cycle, with no flash write and nothing of the base's state lost. Projects are the open part, and they decide
whether dual boot ships (owner, 29 November 2026: Modwerk projects must not be damaged, and stock projects must
still open on Modwerk).
