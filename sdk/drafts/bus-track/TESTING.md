# Bus Track testing

## 0.1.0-experimental: not tested on a unit

Everything below ran on a computer, on 29 and 30 December 2026. The machine and the mixer were tested apart; the base part
that joins them does not exist, so BUS has made no sound.

### Emulator: the machine and its page

`ot_emu`, stock OS 1.40C as an MKII, a blank project the OS made. There was no Modwerk base: `machine.c` was placed in
memory by the test, which also stood in for the base's hooks; the next table has the real one.

| What | Result |
| --- | --- |
| BUS is refused on T1-T6 and T8 | pass |
| Choosing BUS: all six sends 0, in both copies of the Part and at the DSP | pass |
| T7's AMP page shows T1-T6 under BUS SENDS; T6's own AMP page stays stock's | pass, seen on screen |
| Knobs A-F each set their own send, reach the DSP and stop at 0 | pass |
| Step locks and scene locks from the panel, all six | pass |
| SRC knobs change nothing; the SRC SETUP handler takes all six (called directly) | pass |
| Leaving BUS, both ways: T7's own AMP values back in both copies and at the DSP | pass |
| Leaving BUS: every other byte of the Part as before | pass |
| Stock's Part check on BUS | failed first: it set T6's send to 127. Passes since `bus_track_validate` |
| A scene lock made on a send, then leaving BUS | the lock stays and moves T7's AMP value: a limitation |

Before that, on the stock AMP page: LFOs and the crossfader reach the DSP for all six values (NOTES.md).

### Emulator: the package on the real base

`ot_emu` with the beta base 0.8.13 (`027aa40c`), built here from the source and identical to the committed one, and BUS's
package (`dfe0ace9`) installed over the emulated USB. 30 December 2026. No engine, so no sound.

| What | Result |
| --- | --- |
| The package installs, saves to the card and runs; no refusal, crash or stall logged | pass |
| BUS is in the SRC SETUP machine list; T3 refuses it, T7 takes it | pass, seen on screen |
| SRC and SRC SETUP are empty on BUS, and SRC SETUP's knobs change nothing | pass |
| T7's AMP page with the six sends (the test put in the page hook the base lacks) | pass, seen on screen |
| Choosing FLEX in the list: T7's own AMP values back | pass |
| The base's Part check with BUS installed: all six sends kept | pass |
| The same check with BUS missing, as at power-up before modules return | **T6's send goes from 40 to 127.** The base has to keep it |
| Saving a project, restarting, loading it | not tested: no set was mounted in the emulator |

### DSP interpreter: the post-FX mixer

`post_gate.py`, on two simulated cores that share memory. No unit, no Modwerk base and no overlapping calls.

| Check | Result |
| --- | --- |
| Each send alone and all six together match a bit-exact model | pass |
| At 64 a send is unity, 32 samples late; at 0 it is exactly silent | pass |
| T7 and T8 never reach the bus | pass |
| Jumping locks; six full-scale tracks limit and never wrap | pass |
| 66 start offsets and core skews: always two blocks late, all six together | pass |
| Stock's registers and stack are kept after each track | pass |
| Five deliberately broken mixers | all caught |

At worst 54 instructions a sample on the T1-T4 core and 45 on the T5-T8 core, counted, not timed.

### DSP interpreter: the pre-FX mixer

Written first and kept for a later PRE setting.

`engine_gate.py`: every send alone and all six together match a bit-exact model. No key bus, a wild counter, jumping locks
and full-scale input behave as designed. About 77 instructions a sample at worst, counted, not timed.

### Host

`test_part.c`: 2000 random Parts through choosing and leaving BUS; all AMP values return and no other byte moves.

## On the unit

Not tested.

## Stock flows

Not tested on a unit. In the emulator, T6's AMP page and T7's after leaving BUS were stock's.

## Sound quality

Not tested. BUS adds gain and clips at 24 bits; it has no waveshaper, so aliasing comes only from that clipping.

## Performance

Not measured.
