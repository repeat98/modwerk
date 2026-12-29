# Track Trig Mode testing

## 0.1.1-experimental: all six modes per track

Run on the submitter's unit as a Modwerk package on 28 and 29 December 2026 (MKI, OS 1.40C, base 0.8.13; the record is under "On the unit"). Base 0.8.12 was asked for; the site gave 0.8.13, released the same day.

- `verify.py` passed on 11 December 2026: the take-hook frame is 32 bytes and `trigmode.s` assembles.
- `npm run device:test` ran three times on the twin: on 28 December one run failed with "core0 peaked at 984 per mille with everything at once" and the next passed (peak 483); the procedure's run of 29 December passed (below). The price runs peaked at 41 to 49 % with and without the module. The one peak did not repeat and is not explained.
- A first hand run of the procedure's steps on 28 December (same twin, same package) also passed: a 120 s soak (2400 operations, 656 pattern changes, no crash or stall) and the CPU price, 0 % of a frame.
- Reported by Hteah earlier, for the same change in his own octabam-based image and not this package (ACCLOOP36, MKI, OS 1.40C, flashed, 10 December 2026): every track given a different one of the six modes, changed track, SAVE PROJECT, reopened the project, changed them all again: every track kept its mode. Once, on the first try (T1 CHROMATIC, T2 SLOTS, back to T1), T1 showed TRACKS; it did not happen again, with that image or with this package, and is not explained.

## On the unit

Steps 6 to 10 of the test procedure ran on the submitter's unit (development twin 9c07f49a of base 0.8.13 (RAM boot, nothing flashed), MKI, OS 1.40C), step 11 by hand in a timed trial the day before, step 12 by the submitter on the flashed base. 0.1.0's record, from the owner's MKII, follows it.

### Test procedure: track-trig-mode 0.1.1-experimental, 2026-12-29

Build: revision `a2fa7acb534d` with uncommitted changes (this record's evidence, captures and manifest; the module's source is f15885d6's), package `track-trig-mode.mwrm` SHA-256 `b8c4ec691e6ce5fbe63a35724109bc613c324bb2f70d70e58e4203a26365fbd0`. `npm run test:procedure -- track-trig-mode --share /tmp/modwerk-share.sock --no-emulator --package track-trig-mode/track-trig-mode.mwrm --out track-trig-mode --price-base 'development twin 9c07f49a of base 0.8.13 (RAM boot, nothing flashed), MKI, OS 1.40C'`, 312 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure track-trig-mode` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- track-trig-mode` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A02: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out track-trig-mode/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry track-trig-mode/device-test.md track-trig-mode/track-trig-mode.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A02: back on A02 from A01, Part 1 on A02 reloaded, mutes back to none; working = saved | `node scripts/device.mjs test track-trig-mode/track-trig-mode.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --log track-trig-mode/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start track-trig-mode/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out track-trig-mode/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --write --base 'development twin 9c07f49a of base 0.8.13 (RAM boot, nothing flashed), MKI, OS 1.40C' track-trig-mode/track-trig-mode.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start track-trig-mode/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed (28 December 2026, a timed trial of the same package on the same twin, the unit held with `npm run unit -- hold`): the MKI's pick, FUNC + DOWN opens stock's trig-mode list, UP / DOWN move it, releasing FUNC picks. T1 TRACKS, T2 SLOTS, back to T1: TRACKS (#2842). QUICK MUTE on T1, SLOTS on T2, DELAY CONTROL on T3: each kept across track changes, read on the LCD and in the table at 0x100f85e8. After a track change the first FUNC + DOWN opened on that track's mode and stepped from it. MIDI mode and back: the modes were as before. The table was put back by hand; T3 ended on SLOTS where it had started on SLICES (a miscount of mine), in battery RAM of the RAM-booted twin only |  | LCD captures (media/, capture.json) |
| 12 | Submitter's own stage | unit | passed (28 December 2026, Hteah at his MKI, the package installed and kept on the flashed base 0.8.13, 027aa40c): "I loaded chromatic into1, Slots into 2, Slices into 3, Static into 4, Dlay Ctrl into 5.", corrected to "Quik Mute on 4"; SAVE PROJECT, then "All the modes stayed after the power cycle." and "I reloaded the project and the modes stayed." After a second power cycle the module was still installed (inventory). Not run: TRACKS through a power cycle |  | the submitter's words |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| T1 on TRACKS, T2 on SLOTS, back to T1 (#2842) | TRACKS is now kept per track | step 11 | passed: T1 showed TRACKS |
| QUICK MUTE and DELAY CONTROL on one track each, another mode on the next | both are now kept per track | step 11: T1 QUICK MUTE, T2 SLOTS, T3 DELAY CONTROL | passed |
| Right after a track change, the first FUNC + UP / DOWN | 0.1.0's fix-up of the list's cursor is gone, and a track change can now switch to TRACKS, QUICK MUTE or DELAY CONTROL | step 11: the list opened on the new track's mode and stepped from it | passed |
| A project saved with 0.1.1, digits 4 to 6, SAVE, a power cycle and a reload | the line and the battery RAM table hold new values | step 12: T4 QUICK MUTE (5), T5 DELAY CONTROL (6), with T1-T3 on 1 to 3 | passed; TRACKS (4) not run through a power cycle |
| MIDI mode and back | the hooks are gated on audio tracks | step 11 | passed |
| A project saved with 0.1.0 | its line holds only 0 to 3 | | not run: no such project on this unit; the values 1 to 3 mean what they did |
| Beside Play Modes | a track change can now put the trig mode word on TRACKS | | not run: Play Modes was not installed; modules:compat (step 2) passed |

#### Left for the submitter at their unit

- done in step 12: project save, a power cycle and a project reload with it installed
- not done: MIDI, scenes and recording with it; it beside other modules on the unit (it was the only one); TRACKS through a power cycle
- not applicable: its sound (it makes none), two instances (one copy serves every track)

#### For the pull request

Tested on a unit: package b8c4ec691e6c, development twin 9c07f49a of base 0.8.13 (RAM boot, nothing flashed), MKI, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; step 11 by hand; the developer's stage done on the flashed base 0.8.13.
Edge cases: the table above, one row a case; two not run (a 0.1.0 project, beside Play Modes).

### Agent test on the unit, 2026-12-29

Command: `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry track-trig-mode/device-test.md track-trig-mode/track-trig-mode.mwrm`

- Package `track-trig-mode.mwrm`, Track Trig Mode, SHA-256 `b8c4ec691e6ce5fbe63a35724109bc613c324bb2f70d70e58e4203a26365fbd0`
- Tested in RAM and rolled back at the end without saving
- Self-test with the package installed: selftest passed; modules 1/1 intact, 0 with DSP effects; together 0/0 ran (last batch - - - - - - - -), peaks CPU 0% T1-4 0% T5-8 0%; longest frame 377 us; card set 4, 0/1
- All at once, playing (): CPU 333, T1-4 peak 339, T5-8 peak 429 per mille
- Part switches: 12 of 12 ran their own effects within 3 s
- Crash test: not run
- Inventory at the end: the same as before the run
- Result: passed

Left for the developer at the unit: listening (how it sounds and plays, timing by ear), MIDI, scenes and recording, the module beside the other modules installed on the unit, installation, the power cycle and what survives it.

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

Measured in the emulator, not on hardware: the adapted ot_emu (MKI panel, `--dsp --frame`, the DSP cores in lockstep, pace off) on the development twin 9c07f49a of base 0.8.13, 29 December 2026, with the package the unit ran (b8c4ec69) installed over the emulated USB link. The card was a scratch image: an empty template project, a test tone on static slots 1-8 and trigs on T1-T4, transport playing. No sample sounded there (the main output read 0), so the tracks' voices were not a load in either run. A private runner (not in the repository) drove ot_emu's line protocol in emulated time, set PC watches on every word of the module's code and on stock's MIDI handlers, and sent the same 15 s flood with the module and without it: one three-byte message every emulated ms, a clock byte every 10 ms (250 BPM), STOP and PLAY, Part 2 and Part 1, and the module's own gestures (9 track selects, 8 FUNC + DOWN / UP picks). The record is evidence/performance.json; `npm run perf:audit -- check sdk/octatrack/modules/track-trig-mode/evidence/performance.json`:

```
✓ record          coldfire record for track-trig-mode@0.1.1-experimental
✓ cycles          worst event 416 of 96505 cycles (0%)
✓ stock benchmark under the same flood the longest frame interrupt grows by 0.4 us (0.1% of the 362.8 us frame) and idle time falls by 0.2 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

How the cycles were counted, what each run's handlers counted (one entry more than the flood sent in each run, not explained) and a first pair of runs are in the record's method lines. 0.1.0's flood (8 December 2026, the owner's runner, base 0.8.5) read 49.1 % and 49.0 % on a drum project.
