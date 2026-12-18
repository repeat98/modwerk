# QVerb 0.1.0-experimental · 18 December 2026

**Hardware untested.** This is the native SHARC prototype on Modwerk `ff17d131c388`, with the [OT reference](../bank.py) pinned and the previous interpreter at `2b2975549` as the performance baseline. No USB trial, flash, Keep, save or restore was attempted.

## Sound and state

- The [host test](../tests/host.py) compared both wet outputs sample by sample and all 65,536 delay words with the OT integer model after 1,024 samples per program at three LEN/TIME/SPD/DEP settings (64/64/64/64, 0/0/127/127 and 127/127/0/0). All 76 programs matched. The room, hall and plate host demo was byte-identical to the earlier render.
- Sixteen interleaved host states with different starting memory contents matched separate renders byte for byte over 2,200 blocks each. The run covered delay wrap, changing programs, a reset, silence, dry bypass and left and right impulses. Address and undefined behavior sanitizers passed the host vector driver with program changes over 256 blocks per program.
- The [SHARC simulation](../tests/simulator.py) compared hashes of the stereo outputs, accumulator, residual, B, M, mutable instruction words and final delay memory with host C. All 76 programs matched in both layouts. Each program ran 16 clearing blocks then 32 timed blocks of 32 frames with control changes halfway through. The final delay hash runs outside the timing interval.
- On the fast layout, all 76 programs also matched through a program change at block 12 of 48. The highest observed block in that run took 74,039 cycles. A separate 2,200-block test of concert hall 15 matched through delay wrap and peaked at 70,581 cycles.
- Two [synthetic tests](../tests/test_native.py) check branch routing, the order of reads and writes, stream lengths and which silent taps must stay active for later edits.

## Timing

Peak EMUCLK cycles per processing call over the 76-program sweep, with the delay ring in L2. The two versions were measured separately. These are simulation results. Cache behavior, dispatch and competing voices can change the cost on a unit.

| Code placement | Interpreter | Native | Highest native clearing block |
| --- | ---: | ---: | ---: |
| L2 | 306,582 | 131,216 | 122,272 |
| L1 | 169,349 | 74,056 | 60,979 |

Program 51 was the most expensive active program in both native runs. The following numbers count retired instructions between timer reads on the fast layout, averaged over 32 active blocks. They are a different measure from elapsed cycles.

| Program | Interpreter | Native |
| --- | ---: | ---: |
| 10 Small Room | 105,311 | 21,751 |
| 15 Concert Hall | 105,282 | 20,258 |
| 19 Large Vocal Plate | 105,354 | 21,542 |

The sizing link reported 39,052 bytes of code and 47,616 bytes of data, up from 7,112 and 47,312. A SHARC instance uses 263,424 bytes of state, up 384 bytes. Sixteen states alone take 4,214,784 bytes. The temporary linker window makes no reservation in a base.

## What limits the trial

[FX Setup](../../../../machines/digitakt-ii/elekloader/base/insert-fx-setup.c) uses a 666,667-cycle block, a 68% floor and a 95% line. Integer arithmetic gives 179,982 cycles between them before other effects. The native peaks fit once within that allowance. Even 16 times the lowest fast-code mean (55,735 cycles) would take about 892,000 cycles. This extrapolates single-instance simulation. The descriptor keeps its conservative provisional price until measured on a unit.

The [slot map](../../../../../src/engine/elektron/dt2-fx-slots.ts) has 14 permanent effects plus VRBN in the development layout. The 4-bit selection has no spare ID there. A kit also stores only eight insert records, with a send taking two. No existing slot or kit field was repurposed.

During initial staging as a module, `npm run test:procedure -- digitakt-ii:qverb` stopped at step 1. `module:doctor` found no release pin and incomplete release documentation, tutorial and capture provenance. Steps 2–12 did not run. The controller remains with the offline draft until a compatible base and actual package exist.

## Next hardware pass

Reserve a stable effect ID, code space and delay storage in separately reviewed base work. Recheck processing cost in that exact layout. If eligible, start with one temporary RAM send, monitor the cost while feeding all 16 tracks, change programs during sustained input, check independent send levels, silence and tails, and run the complete procedure including coexistence, kit recall, removal, soak and rollback. Capture the controls and identify the tested build before publication.
