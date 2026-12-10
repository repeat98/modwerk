# Octatrack base 0.8.6: the frame ceiling counts how late the frame entered, 3 December 2026

## Why

- A tester (base 0.8.5, FM Synth on T1 with RESONATOR on FX1 and COMPRESSOR keyed by Sidechain on FX2, Amiga in another Part) hears random loud clicks at pattern changes from Part 1 to Part 2 (#998). Moving the first step of the Part 2 pattern's notes on every playing track 1/192 of a step later stopped them. 1/384 still clicked.
- Their shared diagnostics, about an hour of one start: the late-entry wait held 4 entries, all 80 to 110 µs late and none after a frame interrupt of 450 µs or more. The keys before them were PATTERN + a trig while playing. The guard shed 63 module renders on T1 to T4, T6 and T8.
- Each held entry is a skipped DSP frame: 16 samples at full scale on both main channels, the click recorded on 10 and 27 November. That the wait can hold entries only 80 to 110 µs late is the price of stall 56 (`LATE_LO`).
- The ceiling (`FRAME_CEILING`, 443 µs) keeps a module render from ending the frame past the point where the next entry would be 80 µs late, but it measured from this frame's own stamp. A frame that entered late, after a heavy one before it, could pass the check and still put the next entry in the window. A Part change and the new pattern's step-1 note starts are two such frames, one right after the other. 1/192 of a step is about one frame at the tester's tempo, so this fits their workaround. It is read from the code and the records, not measured on a unit.

## Change

- `machine_registry.c`: `mw_frame_enter` keeps `entered_late`, the entry's lateness plus any wait on top. `guarded_as` judges the ceiling against `FRAME_CEILING - entered_late`. A frame that entered on time is judged as before. One that entered late drops a module render for that frame: a one-frame dropout on that track, where the wait's click would have hit every track. After a wait the ceiling is 253 µs, which also breaks a run of held entries before `WAIT_RUN` brakes.
- `test_machine_registry.c`: a render that fits a frame stamped on time does not run in one that entered 60 µs late (fails without the change). `entry()` checks `entered_late` against the lateness and the wait.

## Builds

- base 0.8.6 `2b419dec29bb66191078e5c383f19f5f7a593ea069a7e87e704d9a9d904e7aff`, package `fc9bf65e…`, fills `abcbb8b1…`. The base also takes Mute Modes 0.2.5's table-owner admission (a2570adc9), which no build had included yet.
- browser `.bin` = `build_core.py` `.bin`: `ae6c085860ceb30c14a3c3c4a3ae4dcee2faa567437051f04181295d3ef241be` (851,288 bytes). Packed 851,272 of 851,712, 440 free; MAIN 1,365,719.
- `octatrack:module-packages -- --base-only` relinked the six base-bound rows: only `requiredBase` changed.

## Tests

- Host: `python3 -B -m unittest discover -s sdk/tests -p 'test_machine_events.py'`, 21 pass. Without the change, `test_machine_registry.c`'s new check fails.

## On a unit

Not tested: no unit was on USB on 3 December. The run that settles it, about five minutes per twin, on `--dev` twins of this source and of the commit before it (`a2570adc9`):

1. The tester's set as a rolled-back trial (`~/.cache/modwerk-local/ot/fraki-repro`: FM Synth T1, RESONATOR T1 FX1, COMPRESSOR + Sidechain FX2 on T1 and T3, Amiga T2) on two Parts. Use two patterns with notes on step 1 of every track, one on each Part.
2. While playing, queue the other pattern 32 times (PATTERN + trig, so the Part changes at the new pattern's step 1, the tester's case; `partN` from the Part menu is not that case). Read `late` and `guard` before and after.
3. Pass: the twin before the change waits at the switches; this one waits at none or far fewer, sheds at most a few module renders more, and nothing stalls. Recording MAIN, the clicks go with the waits.
