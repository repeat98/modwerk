# Digitone II: the link's `reboot` on a unit, 5 December 2026

The development link's `reboot` (#2685) on the contributor's Digitone II (@prodbysmolec), OS 1.12, in the same session as [the development link stack](2026-12-05-digitone-ii-dev-stack-on-a-unit.md). The unit's flashed image at the start was that record's development package `a158dc91…` with Voice Spread, whose gate does not know the reboot's mailbox (`MWBR`).

- **Image 1:** this branch's development package `457c4899c8b05a7dc05594006eb9d6ca396752117072ca3d8e5f2742e68fd48c`, built at `95148a3a1`, linked with Voice Spread 0.1.0 by Elekloader 0.11.0's patcher: `.syx` `e16f8c7de92d9016c9c15b98a40ab7f07398d0794f730ec8d221399283367468`. RAM-booted only.
- **Image 2:** this branch merged with the store fix #2684 (`fix/digitone-ii-projdata-working-state`), with Voice Spread: development package `6ee31d89…`, `.syx` `44ec693b39f492bdf51e730376e86e3075f241f82b764c580b8d525ffbbda406`. RAM-booted first, then flashed.
- **Who did what:** the agent drove the unit over the link (the RAM boots, every `reboot`, `ident` and `bootdiag`). The developer flashed image 2 with their YES at UPGRADE OS NOW?.

## Results

| Image | Check | Result |
| --- | --- | --- |
| 1, RAM-booted | an unsaved change (Attack Time 42), then `reboot` | answered "bank 0"; the link answered again after 10.5 s with boot 0, because the flashed `a158dc91…` image has no `MWBR` gate. Attack Time 42 survived, so the reboot wrote the working state |
| 2, RAM-booted | `reboot` while the pattern played | refused, "the unit plays: stop it" (status 8): nothing written, no restart |
| 2, RAM-booted | an unsaved change in Voice Spread only (25 / HIGH), then `reboot` | answered "bank 0"; the link answered again after 10.7 s; the flashed `a158dc91…` image read 25 / HIGH |
| 2, flashed | `reboot` | answered "bank 0"; boot 9; `bootdiag` marks `00000000 4d575204` (`MWR` 4: the reset was next) |
| 2, flashed | a second `reboot` | answered "bank 1"; boot 9. The banks alternate: each start switches the bank stock writes, and the earlier "bank 0" twice had a RAM boot between them |
| 2, flashed | another `reboot`, later | the link answered again after 10.8 s; boot 9 |
| 2, flashed | a loader trial of `corner_dot` kept (`try --keep`: modules live 1), then `reboot` | answered "bank 0"; 10.7 s; boot 9, modules live 0: the kept module is gone, as at a power cycle |

Each timed restart took 10.5 to 10.8 s, until the link answered again.

## Not run on a unit

- The refusals at UPGRADE OS NOW? (6), after a disarm (1) and after a person's press (5): host test only.
- The sound and the UI during the working-state write.
