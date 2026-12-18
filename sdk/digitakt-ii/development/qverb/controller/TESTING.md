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

The sizing link reported 39,052 bytes of code and 47,616 bytes of data, up from 7,112 and 47,312. A SHARC instance uses 263,424 bytes of state, up 384 bytes. Sixteen states alone take 4,214,784 bytes. The layout 5 package reserves 96 KiB of code and data space.

## Development layout 5

The [base draft](https://github.com/repeat98/modwerk/pull/3036) at `09af748a0` built with the QVerb
descriptor and USB machine support. Base `3aae00a3` linked with OS 1.17 into QV01, set `da33c5d6`.
The private MWRM measured 88,672 bytes with SHA-256
`dc6f95d153bbd986693a7e62ec56af15695ffd83fee6a6e8e0841c747c7613fb`.

- The controller harness accepted the package and tested acknowledgement, timeout, selection in both lists, kit recall, removal and fully wet send MIX. The frame harness checked 16 track codes and the echo.
- The dispatcher harness checked independent init and processing pointers for 16 tracks and three sends with and without USB machines. A 260 KiB stride reserves 5,058,560 bytes total in DDR. The simulator times L2 delay memory and cannot measure the real DDR penalty.
- [FX Setup](../../../../machines/digitakt-ii/elekloader/base/insert-fx-setup.c) uses a 666,667-cycle block, a 68% floor and a 95% line, leaving 179,982 cycles before other effects. The provisional 155,000 cycles for first and additional voices adds about 18% to the L2 peak. In the host harness a first insert fit, a second insert or simultaneous send was refused, and two overloaded windows braked the send when tested alone.
- There is no QVerb-specific voice limit. The kit still stores four tags and eight records. An insert costs one record and a send costs two. Sixteen tracks can share a send.

Initial module staging stopped at step 1 of `npm run test:procedure -- digitakt-ii:qverb` for a missing release pin, release documentation, tutorial and capture provenance. The source remains outside the public library.

## Next hardware pass

The owner's DT2 identified as base 0.3.1, set `6bcc570c`, five modules live. It lacks layout 5.
A RAM boot alone cannot update the SHARC receiver. With a matching base, measure an insert and
a temporary send separately. Feed all tracks to the send, monitor busy playback, change programs,
check send levels, silence and tails, and run the complete procedure including coexistence, kit recall,
removal, soak and rollback. Capture the controls and identify the tested build before publication.
