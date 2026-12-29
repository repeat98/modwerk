# Pattern Mute testing

## 0.1.1-experimental: a project change no longer brings the last project's mutes (#3240)

**Cause.** Stock 1.40C's load of a project (read in the OS on a computer) raises `ev_project_new`, then switches the project directory, then loads the banks (`ev_bank_load`, caller `0x400853de`). 0.1.0 read `patmute.work` by comparing two project names, which can both still be the last project's, so it read the last project's file. It now reads at that bank load only.

- `python3 -B verify.py`, 28 December 2026: 43 of 43 pass. New: a load in stock's order into a project with and without a file and back, a bank load of another kind and a bank write during a load, a load that never ends, and RELOAD PROJECT with and without a saved file.
- **Emulator, not hardware** (adapted `ot_emu` as an MKII without the DSPs, development twin `2db94123` of base 0.8.13, a card with TEMPLATE, T3 and T5 pattern-muted on A01, and TESTB, a copy without a mute file), 28 December 2026, the same panel steps on both packages:

| Case | 0.1.0 (`bd8bdfa3`) | 0.1.1 (`f36e943a`) |
|---|---|---|
| PROJECT > CHANGE from TEMPLATE to TESTB, FUNC held | cells 3 and 5: reproduced | no cell |
| T4 muted in TESTB, SAVE, T1 muted, RELOAD PROJECT | cells 3, 4 and 5: TEMPLATE's mutes were saved into TESTB | cell 4 |
| CHANGE to TEMPLATE | cells 3 and 5 | cells 3 and 5 |
| CHANGE back to TESTB | cells 3, 4 and 5 | cell 4 |
| CHANGE to CREATE EMPTY PROJECT | not run | no cell |

- The frame hooks (`pm_voice_bind`, `pm_trig_muted`, `pm_in_use`), the key handler and the screen compile to the same instructions as in 0.1.0.
- Performance, emulator, not hardware (twin `2db94123`, eight FLEX tracks with a trig on every step, 15 s MIDI flood): longest frame 54.5 % on stock, 54.6 % with 0.1.1; no message dropped, no stall. The cycle count per frame is 0.1.0's, whose frame code is unchanged ([evidence/performance.json](evidence/performance.json)).
- **On the unit**, the owner's MKII, OS 1.40C, RAM-booted on development twin `2db94123` of base 0.8.13 (nothing flashed), 29 December 2026, two scratch projects made for it, the package as a RAM trial, read from the LCD over USB:

| Case | 0.1.0 (`bd8bdfa3`) | 0.1.1 (`f36e943a`) |
|---|---|---|
| T3 and T5 pattern-muted in PMTEST1, SAVE, CHANGE to a new empty PMTEST2 | not run | no cell |
| T4 muted in PMTEST2, SAVE, T1 muted, RELOAD PROJECT | not run | cell 4 |
| CHANGE from PMTEST2 to PMTEST1 | cell 4, PMTEST2's mute: reproduced | cells 3 and 5 |
| CHANGE back to PMTEST2 | not run | cell 4 |

- Not observed on a unit: RELOAD PROJECT in a project saved without mutes (host checks only), and a power cycle with 0.1.1 kept.
- Seen and unchanged from 0.1.0: with the PATTERN layer on, FUNC in stock's naming window draws the strip over that window's top right corner. The letters stay readable.
- `npm run test:procedure -- pattern-mute` on package `f36e943a`: steps 1 to 4 and 6 to 10 passed, 29 December 2026, 304 s, revision `39a3bb9f`, twin `2db94123` of base 0.8.13 (RAM boot, nothing flashed), MKII, OS 1.40C, a scratch project on B01; step 5 not run (no emulator session given). The soak (120 s of program changes, START and STOP, mutes, levels) logged no new crash, stall or frozen frame. The run before it stopped at step 6, with nothing installed: the tool did not find the Part menu open. The same steps then worked five times out of five and the full run passed.
- CPU, `npm run device:price`, the same scene: with no pattern mutes in the project +0.0 points of a frame and +0.1 of the CPU meter; in the procedure's own run, where two patterns of the project had mutes, +0.4 and +0.4 (it rests only while no pattern has one).
- Afterwards the owner's project was loaded again: its current bank's Parts and patterns were byte for byte as read before, and the 26 kept modules were back on the release base.

**Edge cases**

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| CHANGE into a project with, and without, its own file | the read moved to the bank load | the tables above, on the unit and in the emulator | passed |
| RELOAD PROJECT with an edit after SAVE | the reload path was rewritten | on the unit and in the emulator | passed |
| RELOAD PROJECT, no saved file | new: it clears the table | `verify.py` only | passed; not on a unit |
| Installed into a project whose file exists | the install reads the file once | on the unit: trials started in PMTEST1 and PMTEST2 | passed |
| A trial ended before stock saved | mutes are written at stock's saves only | on the unit: a mute set just before the trial ended was gone | as documented in the README |

## Software

- `python3 -B verify.py` on 6 Dec 2026: 32 of 32 pass. pattern_mute.c compiled for the host against simulated memory, keys and files: the double tap and its 0.3 s window, FUNC + TRACK in each layer (taken only in PATTERN, never in MIDI mode, key repeats ignored), the voice-bind and trig-muted answers per pattern, `ev_in_use`, the overlay cells, a background save, SAVE PROJECT, RELOAD PROJECT, a new project, a LOAD of another project while stock's directory still names the old one, a damaged file left alone, and an install into a running project.
- `npm run module:dev -- pattern-mute --build-only` on 6 Dec 2026: the package builds (2508 bytes of code and data, 14 hooks, 0 stock-code sites).

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

### Test procedure: pattern-mute 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `pattern-mute.mwrm` SHA-256 `bd8bdfa3c0b00cf32395228b36c6c945a4580af57e8eee42016c1da0ac8a4517`. `npm run test:procedure -- pattern-mute --share /tmp/modwerk-share.sock --no-emulator --out pattern-mute`, 315 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft pattern-mute` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- pattern-mute --build-only --out pattern-mute/pattern-mute.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out pattern-mute/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry pattern-mute/device-test.md pattern-mute/pattern-mute.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3; working = saved | `node scripts/device.mjs try pattern-mute/pattern-mute.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log pattern-mute/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start pattern-mute/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out pattern-mute/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' pattern-mute/pattern-mute.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start pattern-mute/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed on the fixed build bd8bdfa3 (8 December 2026, 240 s trial): FUNC FUNC said PATTERN MUTE; FUNC held showed the P strip; FUNC + T2 filled cell 2 while stock's global mutes stayed T3 only; on C01 the strip was empty, back on C02 cell 2 was filled; FUNC + T2 cleared it; FUNC FUNC said GLOBAL MUTE. The first build (aaf42343) failed this step: see below. Not observed: the muted track going silent (nobody listened), SAVE PROJECT, RELOAD and a power cycle |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- a key gesture: the gesture in menus, SETUP pages, dialogs and the message box; a quick second press; a module holding a neighbouring gesture; each modifier (FUNC, SCENE A, SCENE B, a held trig) held before the window opens and pressed once it is open, the Part's working copy still equal to its saved one after (a screen check misses a silent lock) (docs/OCTATRACK_MODULE_EDGE_CASES.md#key-gestures-in-windows)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Installed into a running project after a RAM boot | the table is read at install | step 11 on aaf42343 | FAILED: FUNC + TRACK fell to stock's global mute (the load-job record was empty, so the table was never read); fixed in bd8bdfa3, host check added |
| Global mutes untouched in PATTERN | stock's mute word must not change | step 11: part-state read before and after FUNC + T2 | passed on bd8bdfa3: T3 only, as at the start |
| Pattern change | the table is per pattern | step 11: C01 and back to C02 | passed |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package bd8bdfa3c0b0, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested. Flows it touches: FUNC (never taken), FUNC + TRACK (taken only in the PATTERN layer, audio tracks), the project save, reload and load (its own file only).

## Performance

Measured in the emulator, not on hardware: the adapted ot_emu (`--mkii --dsp --frame`, pace off) on the development twin 17abd3e0 of base 0.8.5, the DRUMS fixture card, transport playing, 8 December 2026, with the package the unit ran (bd8bdfa3) installed as a trial over the emulated USB link. A private runner (not in the repository) set PC watches on every instruction of the module image, on stock's MIDI handlers and on the frame interrupt's epilogue, and sent the same 15 s flood with the module and without it: one three-byte message every emulated ms, a clock byte every 10 ms (250 BPM), STOP and PLAY, Part 2 and Part 1, and the module's own gestures. ot_emu keeps at most 2,000,000 PC hits a run, so the module's instructions were watched in five runs of the same flood, 3 s each; two of them reached the cap shortly before their window ended (details in the record). The record is evidence/performance.json; `npm run perf:audit -- check sdk/octatrack/modules/pattern-mute/evidence/performance.json`:

```
✓ record          coldfire record for pattern-mute@0.1.0-experimental
✓ cycles          worst event 5408 of 96505 cycles (6%)
✓ stock benchmark under the same flood the longest frame interrupt grows by 1.5 us (0.4% of the 362.8 us frame) and idle time falls by 0.4 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

How the cycles were counted: One event is one frame interrupt's module work: the voice-bind test (pm_voice_bind) for each voice the sequencer binds in that frame. Static: pm_voice_bind's dearest path is 26 instructions plus the site's jmp (27); the flood saw one call at 32 module instructions, so the bound takes 32 a call, 16 calls a frame: 512 instructions. Measured under the flood below, watching every instruction of the module image in five 3 s windows of five identical runs (ot_emu caps the watches per run): at most 338 module instructions in one frame, 343649 voice-bind calls, at most 32 instructions each. Priced at 16 cycles an instruction; budget: one 362.8 us frame at 266 MHz. Outside the frame interrupt, in the UI task: the key handler (pm_key) at most 93 instructions (86 entries; static bound 1,378) and the screen (pm_draw) at most 6283 (static bound about 6,606).
