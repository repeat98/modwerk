# QVerb 0.1.0-experimental · 18 December 2026

**Hardware untested.** This is an offline development build on Modwerk `ff17d131c388` with the OT reference pinned in [bank.py](../bank.py). The shared FX list, kit storage and USB path have no QVRB registration. No trial, flash, Keep, save or restore was attempted.

## Observed

- The [host test](../tests/host.py) compared both wet outputs sample by sample and all 65,536 delay words with the OT integer model after 1,024 samples per program at three LEN/TIME/SPD/DEP settings (64/64/64/64, 0/0/127/127 and 127/127/0/0). All 76 programs matched. This checks model arithmetic, not the sound of the original hardware.
- Sixteen states with different starting memory contents matched separate renders byte for byte over 2,200 blocks each. The run covered delay wrap, changing programs, a reset, silence, dry bypass and left and right impulses. The host address and undefined behavior sanitizers passed the vector driver for 256 blocks on all 76 programs.
- The [SHARC simulation](../tests/simulator.py) compared hashes of the stereo outputs, accumulator, residual, B, M and mutable instruction words against host C. All 76 matched in both layouts. Four runs per layout covered consecutive ranges of 19 program indices. Each program ran 16 clearing blocks then 32 timed blocks of 32 frames, with control changes halfway through the timed section. Timing uses EMUCLK around a single processing call.
- The sizing link reported 7,112 bytes of code, 47,312 bytes of data and 263,040 bytes per SHARC state. Sixteen states alone take 4,208,640 bytes.

| Simulated placement | Highest observed cycles per 32 frames | Program |
| --- | ---: | --- |
| L2 code and delay storage | 306,582 | 45 |
| L1 code and L2 delay storage | 169,349 | 05 |

## What limits the trial

[FX Setup](../../../../machines/digitakt-ii/elekloader/base/insert-fx-setup.c) uses a 666,667-cycle block, a 68% floor and a 95% line. Integer arithmetic gives 179,982 cycles between them before other effects. An equal split gives about 11,249 per instance. Even the lowest single-program mean with L1 code was 158,607.5 cycles. Multiplying that mean by 16 gives 2,537,720 cycles. Multiplying the observed peak by 16 gives 2,709,584 cycles. Both figures extrapolate from single-instance simulations. These short simulations exclude dispatch and competition with other work. Even the fast single instance needs measurement on a unit. The provisional descriptor cost is deliberately above the allowance.

The [slot map](../../../../../src/engine/elektron/dt2-fx-slots.ts) has 14 permanent effects plus VRBN in the development layout. The 4-bit selection has no spare ID there. A kit also stores only eight insert records, with a send taking two. No existing slot or kit field was repurposed.

With the controller staged as a module, `npm run test:procedure -- digitakt-ii:qverb` stopped at step 1. `module:doctor` found no release pin and incomplete release documentation, tutorial and capture provenance. Steps 2–12 did not run. The controller remains with the offline draft until a compatible base and actual package exist.

## Next hardware pass

First reserve a stable effect ID, code space and delay storage in separately reviewed base work. Recheck processing cost in that exact layout. If eligible, start with one temporary RAM send, monitor the cost while feeding all 16 tracks, change programs during sustained input, check independent send levels, silence and tails, and run the complete procedure including coexistence, kit recall, removal, soak and rollback. Capture the controls and identify the tested build before publication.
