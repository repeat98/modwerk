# Bus Track testing

## 0.1.0-experimental: not tested on a unit

Everything below ran on a computer, from 29 to 31 December 2026. The base part that joins the machine and the mixer does not
exist: the sound runs used private test hooks in its place.

### Emulator: sound

`ot_emu`, stock OS 1.40C as an MKII, both DSP cores, a project with a different tone on each track. The test placed
`post.asm` on both cores, a stub at each of its two sites, and `machine.c` with stand-ins for the base's hooks. T7 was
compared sample by sample with the six tracks' own output, 32 samples earlier.

| What | Result |
| --- | --- |
| All sends at 0: T7 silent, the other tracks as loud as before | pass |
| Each send alone, all six at 64, six different levels, all six at 127 | pass, within 16-bit rounding |
| Filters on T1 and T5 (FX1), T2 and T6 (FX2): T7 gets them filtered | pass: the sends are after the effects, on both cores |
| T7's own FX1 works on the mix | pass |
| No trigs on T7 | pass |
| STOP, PLAY, pause and PLAY, T7 without trigs | failed first: T2's and T3's sends nearly vanished. Passes since `bus_track_frame` |
| Leaving BUS: stock's release after STOP is back | pass |
| FUNC+T1 to T6, one at a time: only that track leaves the bus; unmuted, it is back | pass |
| All six muted: T7 exactly silent, the knobs keep their values; a knob turned meanwhile counts after unmuting | pass |
| An LFO on T1's send with T1 muted: the DSP gets 0 throughout | pass |
| T7 soloed: the bus alone, all six sends. T1 muted but soloed with T7: heard | pass, as stock |
| T2 cued: off the bus with CUE MUTES TRACK on, still on it with the option off | pass |
| COMPRESSOR on T7, FX1 and FX2: MIX 0 passes the bus unchanged, MIX 127 compresses it, MIX 64 blends without a comb | pass |
| DARK REV, SPRING REV and DELAY on T7's FX2: they play the bus; after muting the sources the tail rings and dies away | pass |
| DELAY's dry sound | passes until DIR is 0 |
| PLATE REV | not tested: fully wet it is silent in this emulator on a stock track too |
| T1's LEVEL at 0: gone from the main mix, unchanged on T7 | pass |
| T1's AMP VOL from 64 to 32: T7 gets exactly the quieter track | pass, within 16-bit rounding |
| One track direct and through T7 at equal levels, 256 to 896 Hz | a comb: x1.66, 1.31, 0.78, 0.23, 0.35, 0.92; 32 samples predict x1.67, 1.28, 0.79, 0.22, 0.36, 0.91 |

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
| The same check with BUS missing, as at power-up before modules return | T6's send goes from 40 to 127; BUS puts it back when it starts |
| STOP on the real base, T7 without trigs: all six sends kept | pass (package `0712bdba`) |
| FUNC+T1, playing and stopped: T1's send is 0 at the DSP record, the other five stay; unmuted, it is back | pass (package `68cf9e2d`) |
| Save the project, restart from that card: BUS and T1-T5's sends back | pass |
| The same: T6's send | failed first: 127 instead of 70. Passes since `bus_track_tick` |
| After the restart, choosing another machine: T7's own AMP values back | pass |

### Emulator: sound on the real base, beside other modules

The same base with package `e59bcd0a`, installed over the emulated USB, and the base calling BUS itself. Only the mixer was
placed by the test, behind the base's own code at its two sites. 31 December 2026.

| What | Result |
| --- | --- |
| BUS alone: T7 plays all six exactly | pass |
| The mixer started at random moments: T1-T4 and T5-T6 arrive together, 32 samples late | failed first: 5 of 14 starts had T1-T4 16 samples early. 30 of 30 since each counter follows the frame's marker |
| Mute Modes, each of its four modes: T7 muted, T1 soloed, T7 soloed, T1 muted, nothing muted | failed first in OTFX, OTFX-T and DT-T; all 20 pass since `bus_closed` covers T7 and `bus_track_keep` |
| Sidechain Compressor: T7 ducked by T1, which is not on the bus, and by T5; a silent key changes nothing | pass |
| The same on T5, keyed from T1: the bus gets the ducked T5, exactly; keyed from T7: the bus ducks it | pass |
| Track Solo: hold T7 for the bus alone, hold T1 for T1 alone, let go for all | pass |
| Nine Part changes away and back, two pattern changes, playing | pass; other Parts keep their own AMP |
| T1 muted across a Part change | pass |
| Copy Part 1, paste on Part 3: every byte the same; leaving BUS there leaves Part 1 alone | pass |
| Part SAVE, turn every send, RELOAD | pass |
| Project SAVE, turn every send, RELOAD | failed first: T6's send came back at 127. Passes since `bus_track_load` |
| T6 turned up to 127 by hand | stays 127 |
| Power cut without saving: battery memory and card as they were, then the OS's own start | pass: BUS and all six unsaved sends are back |

### DSP interpreter: the post-FX mixer

`post_gate.py`, on two simulated cores that share memory. No unit, no Modwerk base and no overlapping calls.

| Check | Result |
| --- | --- |
| Each send alone and all six together match a bit-exact model | pass |
| At 64 a send is unity, 32 samples late; at 0 it is exactly silent | pass |
| T7 and T8 never reach the bus | pass |
| Jumping locks; six full-scale tracks limit and never wrap | pass |
| 110 start offsets and core skews: always two blocks late, all six together | pass; the first version failed 44, wherever the cores ran more than two track slots apart |
| A frame missed by one core or both | in step again within four blocks |
| Stock's registers and stack are kept after each track | pass |
| Five deliberately broken mixers | all caught |

At worst 53 instructions a sample on the T1-T4 core and 44 on the T5-T8 core, counted, not timed.

### DSP interpreter: the pre-FX mixer

Written first and kept for a later PRE setting.

`engine_gate.py`: every send alone and all six together match a bit-exact model. No key bus, a wild counter, jumping locks
and full-scale input behave as designed. About 77 instructions a sample at worst, counted, not timed.

### Host

`test_part.c`: 2000 random Parts through choosing and leaving BUS; all AMP values return and no other byte moves. Every
solo, mute and cue state of a track against stock's rule.

## On the unit

Not tested. The plan for the first session: [UNIT_SESSION.md](UNIT_SESSION.md).

## Stock flows

Not tested on a unit. In the emulator, T6's AMP page and T7's after leaving BUS were stock's.

## Sound quality

Not tested. BUS adds gain and clips at 24 bits; it has no waveshaper, so aliasing comes only from that clipping.

## Performance

Not measured.
