# Track Trig Mode testing

## 0.1.1-experimental: all six modes per track

Not run on a unit as a Modwerk package yet. The record below is 0.1.0's and stays until 0.1.1 has its own test procedure run.

- `verify.py` passed on 11 December 2026: the take-hook frame is 32 bytes and `trigmode.s` assembles.
- Reported by Hteah, for the same change in his own octabam-based image and not this package (ACCLOOP36, MKI, OS 1.40C, flashed, 10 December 2026): every track given a different one of the six modes, changed track, SAVE PROJECT, reopened the project, changed them all again: every track kept its mode. Once, on the first try (T1 CHROMATIC, T2 SLOTS, back to T1), T1 showed TRACKS; it did not happen again and is not explained. Not reported: a power cycle with the six-mode version.
- Emulator, octabam build and not this package (ot-mods 7935568): its gate `verify_track_trig_mode.py` passed 9 of 9, the steps of #2842 among them.

Edge cases this change creates, none run on this package yet:

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| T1 on TRACKS, T2 on SLOTS, back to T1 (#2842) | TRACKS is now kept per track | | not run |
| QUICK MUTE and DELAY CONTROL on one track, another mode on the next | both are now kept per track | | not run |
| A project saved with 0.1.0 | its line holds only 0 to 3 | | not run |
| A project saved with 0.1.1, digits 4 to 6, SAVE, reload and a power cycle | the line and the battery RAM table hold new values | | not run |
| Beside Play Modes | a track change can now put the trig mode word on TRACKS | | not run |
| MIDI mode and back | the hooks are gated on audio tracks | | not run |

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

### Test procedure: track-trig-mode 0.1.0-experimental, 2026-12-07

Build: revision `8d29d5e3e623`, package `track-trig-mode.mwrm` SHA-256 `c675513f2fb4c04c309e7166b0198d9971260ca1dd93828921fc1c5fabeb1982`. `npm run test:procedure -- track-trig-mode --share /tmp/modwerk-share.sock --no-emulator --out track-trig-mode`, 308 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft track-trig-mode` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- track-trig-mode --build-only --out track-trig-mode/track-trig-mode.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T1, T5, T7, T8 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out track-trig-mode/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry track-trig-mode/device-test.md track-trig-mode/track-trig-mode.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T1, T5, T7, T8; working = saved | `node scripts/device.mjs try track-trig-mode/track-trig-mode.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log track-trig-mode/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start track-trig-mode/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out track-trig-mode/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' track-trig-mode/track-trig-mode.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start track-trig-mode/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed (8 December 2026, 240 s trial): FUNC + DOWN opened stock's trig-mode list; T1 picked SLOTS and T2 CHROMATIC, then T1, T2, T1 showed SLOTS, CHROMATIC, SLOTS; T2 then SLICES while T1 kept SLOTS; a track with no mode of its own took the one showing. Put back to TRACKS. Not run: QUICK MUTE and DELAY CONTROL, SAVE PROJECT, reload and a power cycle |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- a track machine: the project naming it after it is removed (MISSING); a Part change into a Part that uses it while playing (docs/OCTATRACK_MODULE_EDGE_CASES.md#projects-and-the-installed-modules)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A track with no mode of its own | the README says it takes the mode showing | step 11 | passed |
| Switching tracks with different modes | the track-select detour | step 11: T1 SLOTS, T2 CHROMATIC then SLICES | passed |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package c675513f2fb4, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Software checks

- `verify.py`: the base's take-hook dispatcher frame at 0x400866cc, 0x400867a2 and 0x400888aa is 32 bytes as `TAKE_FRAME` assumes; `trigmode.s` assembles with m68k-elf-as. Passed 6 December 2026.
- Emulator: not tested.

## Stock flows

Not tested. To compare with and without the module: FUNC + UP / DOWN in every trig mode, track changes in each mode, MIDI mode, SAVE PROJECT, LOAD PROJECT, RELOAD PROJECT, a power cycle, and loading a saved project on the stock OS.

## Edge cases to run

- A project saved without the line: every track starts unset.
- The line beside Scale Quantizer's lines: both modules read back their own.
- A short or bad `#TRIG_MODES=` line: what was read stays.

## Performance

Measured in the emulator, not on hardware: the adapted ot_emu (`--mkii --dsp --frame`, pace off) on the development twin 17abd3e0 of base 0.8.5, the DRUMS fixture card, transport playing, 8 December 2026, with the package the unit ran installed as a trial over the emulated USB link. A private runner (not in the repository) set PC watches on every instruction of the module image, on stock's MIDI handlers and on the frame interrupt's epilogue, and sent the same 15 s flood with the module and without it: one three-byte message every emulated ms, a clock byte every 10 ms (250 BPM), STOP and PLAY, Part 2 and Part 1, and the module's own gestures. The record is evidence/performance.json; `npm run perf:audit -- check sdk/octatrack/modules/track-trig-mode/evidence/performance.json`:

```
✓ record          coldfire record for track-trig-mode@0.1.0-experimental
✓ cycles          worst event 128 of 96505 cycles (0%)
✓ stock benchmark under the same flood the longest frame interrupt grows by -0.3 us (-0.1% of the 362.8 us frame) and idle time falls by -0.0 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

How the cycles were counted: Track Trig Mode does no work in the frame interrupt: the flood below saw no module instruction there. Its work is on the UI task and the card task: the trig-mode pick (FUNC + UP / DOWN), the track select and the project file's line. One event is the dearest of these: the project write's claim (tm_wr_claims: eight tracks' modes and the #TRIG_MODES line), at most 145 module instructions by the static count of the assembled unit (tm_line about 85, tm_ln_claims 65, tm_up 55, tm_trk 27); an upper bound from the code, not an instruction count of a save in ot_emu. Priced at 16 cycles an instruction against one 362.8 us frame at 266 MHz as the budget, though none of it runs there. Measured in the flood: 218 track selects through tm_trk, at most 8 module instructions each. The FUNC + UP / DOWN presses there opened stock's trig-mode list without moving it, so tm_up and tm_down did not run; on the unit (8 December 2026, step 11) picks moved the list and each track kept its own mode.

