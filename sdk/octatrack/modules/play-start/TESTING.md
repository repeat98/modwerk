# Play Start testing

## Commands and exact revision

No native image, `module:verify`, or `ot_emu` run has been recorded. Stock guards at `0x4006187c` (SEQ compare) and `0x4006188a` (seqpause jsr) match original OS 1.40C (`section_3_MAIN_OS.bin` SHA-256 `164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e`) as hashed locally; those bytes are not in this folder.

## Hardware and audio quality

### Test procedure: play-start 0.2.0-experimental, package fc5edb16, 2026-12-09 (evening)

Build: revision `a7fc1ac447ce`, package `play-start.mwrm` SHA-256 `fc5edb165d60fc004ac68e57d49d3d14f572617a8576a35da0a48e34c147c7d3`. `npm run test:procedure -- play-start --share 47813 --no-emulator --out 'C:/Users/ROYWAL~1/AppData/Local/Temp/modwerk-procedure/play-start-run9' --scene 'author'\''s unit, the current pattern, Part 1 reloaded, transport stopped, development twin ad5835d6 of beta base 0.8.5'`, 313 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure play-start` | logs\01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- play-start` | logs\02-compat.log |
| 3 | Name the build | host | passed | `npm run module:dev -- play-start --build-only --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\play-start.mwrm'` | logs\03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs\04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end; T1, T3, T4 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket 47813`<br>`node scripts/octatrack-part-state.mjs read --socket 47813 --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\part-start.json'`<br>`node scripts/device.mjs do inventory --socket 47813` | logs\06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share 47813 --testing-entry 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\device-test.md' 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\play-start.mwrm'` | logs\07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: Part 1 on A01 reloaded, mutes back to T1, T3, T4; working = saved | `node scripts/device.mjs try 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\play-start.mwrm' --seconds 420 --socket 47813`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --log 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\soak.json'`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\part-start.json'` | logs\08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share 47813 --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\price.json' --scene 'author'\''s unit, the current pattern, Part 1 reloaded, transport stopped, development twin ad5835d6 of beta base 0.8.5' 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\play-start.mwrm'` | logs\09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket 47813`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run9\part-start.json'` | logs\10-restore.log |
| 11 | Agent by hand | unit | done, below | inside a 300 s trial through the session | evidence/performance.json |
| 12 | Submitter's own stage | unit | done, below | the author at the unit, two 600 s trials | their words, below |

#### Agent by hand (step 11)

Same twin `ad5835d6`, package `fc5edb16`, one 300 s trial, rolled back with a clean verdict. PROJ > MODWERK > SETTINGS listed PLAY START with ON selected, and YES applied it. With ON, eight timed pairs of NO and PLAY while playing (PLAY at most 15 ms slower) and 20 [PLAY] presses in two batches, with STOP and a Part change between, all left the transport playing (`evidence/performance.json`).

#### Submitter's own stage (step 12)

Two 600 s trials of package `fc5edb16` on the same twin, each rolled back with a clean verdict (no crash, stall, freeze or skipped track). Reported by the author, first with PLAY START ON, then with OFF:

- **Arranger mode:** turning the arranger on with FUNC+ARR stopped the playing pattern, and [PLAY] then did nothing until the arranger was turned off again; after that the sequencer ran as expected. The same with ON and with OFF. The module patches nothing on the arranger branch, so this is not its doing; what the project's arrangement held was not recorded.
- **[PLAY] while live recording:** it ended the recording and started again from step 1. The same with ON and with OFF.

#### Keep and power cycle on the flashed base 0.8.6

Same unit, flashed base 0.8.6 (`e05aee5b…`), after a power cycle back from the twin; the inventory held the owner's 24 kept modules. Package `fc5edb16` in a 20 s trial with `--accept` (`npm run device -- try … --seconds 20 --accept`): verdict clean (no crash, stall, freeze or skipped track), accepted; the inventory then listed 25 modules and `do saved` read card set 7, 25 saved, 25 live.

Reported by the author: on 0.8.6 the SETTINGS row read OFF, the default, since this base had never had the module; the choice made on the twin was the twin's own. The author set it to ON, saved the project and power-cycled: it still read ON. Then, without a project save, the author set it to OFF and power-cycled: it read OFF. So the base keeps the choice through a power cycle by itself; the project save plays no part.

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Arranger mode, ON and OFF (review point 1 and 2) | build `a2b33aed2` detoured the arranger branch and with OFF left the wrong flags for stock's TRANSPORT branch | the branch is no longer detoured (`0x40061822` and `0x40061848` dropped); the author toggled FUNC+ARR and pressed [PLAY] with ON, then OFF | the same with ON and OFF (above) |
| [PLAY] while live recording, ON (review point 3) | build `a2b33aed2` skipped stock's LIVE REC test | ON now runs that test before any restart; [REC]+[PLAY], then [PLAY], with ON, then OFF | the same with ON and OFF: the recording ends and the pattern starts again from step 1 |
| [PLAY] while playing and while paused, ON | the remaining two detours | 8 timed pairs and 20 presses with STOP and a Part change between | transport playing after every press |
| The Part after the gestures | a silent change to the Part | procedure steps 6 and 10 | working = saved, nothing to put back |
| Install, trial, roll back | the loader | steps 7 to 9 and three hand trials | every verdict clean; nothing kept |
| Keep and power cycle on this package | the loader and persistence | flashed base 0.8.6, above | pass: kept, 25 modules; the choice kept through a power cycle, with and without a project save |
| Remove, USB unplugged mid-transfer, sync and Undo on this package | the loader | not run on `fc5edb16`; sync and Undo ran on `a2b33aed2` (below) | not run |

### Earlier build `a2b33aed2` (package 372f41b8): test procedure, 2026-12-09

The runs below are on the build before review points 1-3: four detours, the arranger branch included.

#### Test procedure

Build: revision `6a4dcf212378`, package `play-start.mwrm` SHA-256 `372f41b80539b3ff83af3929a5317992879614360c96ba3756ebc3446b0ca8e5`. `npm run test:procedure -- play-start --share 47813 --no-emulator --out 'C:/Users/ROYWAL~1/AppData/Local/Temp/modwerk-procedure/play-start-run2' --scene 'author'\''s unit, bank A pattern 3 (the medium pattern, unsaved), Part 1 reloaded, transport stopped, development twin ad5835d6 of beta base 0.8.5'`, 299 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft play-start` | logs\01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- play-start --build-only --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\play-start.mwrm'` | logs\03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs\04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A03: working = saved, saved once so that RELOAD works at the end; T3, T4, T6 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket 47813`<br>`node scripts/octatrack-part-state.mjs read --socket 47813 --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\part-start.json'`<br>`node scripts/device.mjs do inventory --socket 47813` | logs\06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share 47813 --testing-entry 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\device-test.md' 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\play-start.mwrm'` | logs\07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A03: nothing to put back; working = saved | `node scripts/device.mjs try 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\play-start.mwrm' --seconds 420 --socket 47813`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --log 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\soak.json'`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\part-start.json'` | logs\08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share 47813 --out 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\price.json' --scene 'author'\''s unit, bank A pattern 3 (the medium pattern, unsaved), Part 1 reloaded, transport stopped, development twin ad5835d6 of beta base 0.8.5' 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\play-start.mwrm'` | logs\09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A03: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket 47813`<br>`node scripts/octatrack-part-state.mjs restore --socket 47813 --start 'C:\Users\ROYWAL~1\AppData\Local\Temp\modwerk-procedure\play-start-run2\part-start.json'` | logs\10-restore.log |
| 11 | Agent by hand | unit | done, below | inside 100-120 s trials through the session | screenshots (two in `media/`) |
| 12 | Submitter's own stage | unit | done, 8 December 2026 (USB RAM trials and the Keep above) | the author at the unit | their words, above |

#### Agent by hand (step 11), 9 December 2026

Same twin `ad5835d6`, package `372f41b8`, each part inside its own trial of at most 120 s, rolled back with a clean verdict.

- PROJ > MODWERK > SETTINGS listed PLAY START; YES opened OFF and ON, with ON selected (both screens in `media/`, as the README's steps say).
- With ON, [PLAY] while playing kept the transport playing (it restarts from step 1; with OFF stock pauses) for 20 presses in two batches with STOP and a Part change between (`evidence/performance.json`).
- Not run: MAIN and CUE recorded over USB. Play Start has no audio path; it changes only what [PLAY] does.

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A quick second press | the detour must not leave the transport paused or doubled | playing, PLAY, 100 ms, PLAY | transport playing |
| [PLAY] with the PROJ menu open | a key gesture inside a menu | PROJ, PLAY while playing | transport playing; the menu stayed open, unchanged (screenshot) |
| [PLAY] on a SETUP page | a key gesture inside a SETUP page | FUNC+SRC, PLAY while playing | transport playing; SRC SETUP stayed open, unchanged (screenshot) |
| FUNC held, [PLAY] pressed | a modifier before the press | FUNC+PLAY while playing | transport playing; main page, unchanged |
| [PLAY] from stop | the stock start must stay | STOP, PLAY | transport playing |
| The Part after the gestures | a silent change to the Part | `octatrack-part-state.mjs read` before, `restore` after | working = saved, nothing to put back |
| Persistence: power cycle, USB sync, Undo | the base keeps and reapplies the choice | the author, 8 December 2026 (above) | ON kept through all three |
| Install, Keep, Undo | the loader | Keep and an unaccepted set, 8 December 2026 (above) | passed; inventory 25 modules after each |
| Remove | the loader | not run: the module stays in the author's kept set | not run |
| DSP, memory pool, admission | none: no DSP code, no pool use beyond its 200-byte package, no machine or effect | not applicable | not applicable |
| USB unplugged mid-transfer | the link | not run | not run |
| RAM boot back to the flashed base | boot | the author's power cycle after these runs | to do by the author |


### USB RAM trial 1, 8 December 2026

Build: Play Start 0.2.0-experimental, revision `a2b33aed2`, package `play-start.mwrm` SHA-256 `372f41b80539b3ff83af3929a5317992879614360c96ba3756ebc3446b0ca8e5` (`npm run module:dev -- play-start --build-only`). Unit: the author's Octatrack (MKI/MKII not recorded) on the flashed Modwerk base 0.8.5 (`ddb56b72…`) with 24 kept modules, Mute Modes among them, over the Windows USB bridge. The flashed base answers no development requests, so no driving steps, screen reads or `device:test` ran.

Agent's stage: `npm run device -- try play-start.mwrm --seconds 600`. The trial installed and ran for 600 s. Verdict **FAIL**: the frame guard skipped 33 renders during the trial (on T3). The project in use was heavy (T5-8 DSP about 48 %, ColdFire peaks of 80 to 100 %). The unit's diagnostic log shows the same frame-guard shedding on earlier boots of this project without Play Start. Play Start has no DSP code and acts only on [PLAY], so the project's load is the likely cause, but this run does not prove it. The rollback at the end was refused (`unsafe`, the transport still playing); `recover` rolled it back, and the inventory afterwards matched the one read before, all 24 modules.

Reported by the author during the trial:

1. PLAY START was listed in PROJ > MODWERK > SETTINGS, OFF by default.
2. OFF: the sequencer behaved as on stock.
3. ON: [PLAY] always started from step 1, and [STOP] still stopped.

### USB RAM trial 2, 8 December 2026

Same build, unit and kept set. Agent's stage: the same 600 s trial. Verdict **FAIL**: the frame guard skipped 3174 renders during the trial (on T3 and T4), with the ColdFire at 90 % or more for 1 s; the unit's counter stood at 3230 skipped renders since boot afterwards. The trial rolled back by itself and the inventory matched the one read before, all 24 modules. The log's effect and machine lists and DSP load (T5-8 about 48 to 50 %) are the same as in trial 1, so this ran on a similarly heavy project, not a light one. Frame-guard shedding was also logged on this boot before trial 1 started (+1495 s), without Play Start. Whether Play Start adds to the skips is not settled: it needs the same pattern played with and without the trial.

Reported by the author during the trial: "all behaviors are as expected" for checks 4 to 6 ([REC] + [PLAY] starts live recording; a project saved with OFF reloads unchanged; Mute Modes works beside it).

### Skipped-render A/B, 8 December 2026

Same unit, kept set and heavy project, one pattern played for about 2 minutes each time, read from the base's skipped-render counter (`do diaglog`, `live: … renders skipped`):

| Run | Play Start | Skipped renders |
| --- | --- | --- |
| A | not loaded (the SETTINGS row read ON, but no module acted on it) | 1 (3230 → 3231) |
| B | 600 s RAM trial, PLAY START ON | 4 (3231 → 3235; the trial's verdict counted the same 4, on T3 and T4) |

The five-minute load records over both runs read alike (CPU 67.8 % average, 84.5 % peak, and 72.8 %, 84.3 %; T5-8 DSP about 50 %). Both counts are small beside the 3174 of trial 2, so Play Start did not cause that: trial 2 also covered recording, saving and reloading a project and Mute Modes on this project. One short run each cannot say whether 1 against 4 is Play Start or chance. The trial rolled back by itself, and the inventory matched the one read before, all 24 modules.

### Keep, power cycle, USB sync and Undo, 8 December 2026

Same unit, flashed base 0.8.5 (`ddb56b72…`), Play Start 0.2.0-experimental, build `a2b33aed2`, package SHA-256 `372f41b80539b3ff83af3929a5317992879614360c96ba3756ebc3446b0ca8e5`, transport stopped.

- **Keep:** a 20 s trial with `--accept`. Verdict: no crash, stall, freeze or skipped track. Accepted, so Play Start joined the kept set, 25 modules.
- **Power cycle,** by the author, with PLAY START ON. The inventory read afterwards held all 25 modules, Play Start included. The author reported the row still read ON and [PLAY] restarted from step 1: "everything behaves as expected".
- **USB sync and Undo:** a whole-set offer of the same package, left unaccepted (`device set`, 15 s). Verdict clean; the base rolled it back; the inventory still held the 25 modules. The author reported the row still read ON, [PLAY] restarted from step 1 and [STOP] stopped.

Play Start stays in the author's kept set. To take it out: `npm run device -- remove play-start.mwrm --accept`.

Intended checks (do not mark pass until reported):

1. PLAY START OFF: [PLAY] still pauses and continues, as on stock.
2. PLAY START ON: [PLAY] from stop starts; [PLAY] while running starts from the beginning; [PLAY] from pause starts from the beginning; [STOP] still stops.
3. [REC] + [PLAY] still starts live recording.
4. Save a project with OFF, reload it: the project is unchanged. PLAY START is kept by the base on the SETTINGS page, not in the project.
5. Power cycle with ON: the SETTINGS row should still read ON and [PLAY] still restart (the base keeps and reapplies the choice). Same after a USB sync and an Undo.
6. With Mute Modes installed too: both work (no shared tables any more).

History, for the PERSONALIZE build only: the 0.1.9 card started from step 1 with ON on a unit where `0x460d1aec` is 0. That build had four [PLAY] detours and no settings record; the runs above replace it.

## Stock flows

Compared on the author's MKII, 9 December 2026, development twin `ad5835d6` of base 0.8.5, bank A pattern 3, the same flows without the module, then in a 115 s trial of package `372f41b8` with PLAY START ON and with OFF (set on the SETTINGS page and read back on its screen, then set back to ON). Each result is the transport state read about 0.9 s after the action; MIDI was sent from the computer through `scripts/octatrack-midi-bridge.py`.

| Action | Not installed | ON | OFF |
|---|---|---|---|
| Panel [PLAY] from stop | playing | playing | playing |
| Panel [PLAY] while playing | stopped (paused) | playing (restarted) | stopped (paused) |
| Panel [PLAY] again | playing | playing | playing |
| Panel [STOP] | stopped | stopped | stopped |
| MIDI START, STOP, CONTINUE | no change | no change | no change |

The one difference is the deliberate change: with ON, [PLAY] while playing restarts instead of pausing (README, What changes in a stock flow). With OFF every row matches the unit without the module. The MIDI rows show nothing: this project did not act on MIDI transport in any of the three, so MIDI START and CONTINUE with the module are not tested. The trial's verdict was clean and it rolled back.

Also seen in the edge cases above: the PROJ menu and SRC SETUP stayed open and unchanged when [PLAY] was pressed on them. Not tested: scenes, sampling and recording ([REC] + [PLAY] was reported working by the author on 8 December 2026).

## Performance

Measured on the author's unit, 9 December 2026, Play Start 0.2.0-experimental (package SHA-256 `372f41b80539b3ff83af3929a5317992879614360c96ba3756ebc3446b0ca8e5`, revision `a2b33aed2`) on a development twin of beta base 0.8.5, `ad5835d6` (`build_core.py --dev` with the beta flags but the controller rows and `--stream-channel`, RAM-booted, never flashed). The scene: bank A pattern 3, grid-recorded as the medium pattern (T1-T6 a trig on steps 1, 5, 9 and 13, unsaved). Each run was a trial of at most 120 s, rolled back; nothing was kept.

**CPU price** (`npm run device:price -- --write --base … --scene … play-start.mwrm`, three 8 s readings a state): frame interrupt 43.1 % before and 43.1 % installed and used nowhere, so **0 % of a frame**; CPU meter 59 % and 58.9 %. Readings in `evidence/cpu-price.json`, the price in `octamod.module.json`.

**Key-press record** (`evidence/performance.json`, `npm run perf:audit -- check … --stamp`):

| Check | Result |
| --- | --- |
| cycles | worst event 3,192,000 of 26,600,000 cycles (12 %): [PLAY] while playing with PLAY START ON took at most 12 ms more than a NO press over eight timed pairs through the USB session (USB jitter included; not an instruction count) |
| stock benchmark | none: a key-press module adds nothing to the frame interrupt |
| stress | 20 presses of [PLAY] while playing, ON, in two batches of 10 with STOP and a Part change (Part 2) between: the transport read playing after every press, no hang; guard afterwards longest frame 87.7 %, nothing skipped; trial verdict clean |

The SETTINGS page on the twin listed PLAY START, and its options read OFF and ON with ON selected (screenshots taken, not committed).

## Resources

CPU price 0 % of a frame at rest (above). Memory unmeasured. Authored ROM is one ColdFire unit ([PLAY] gates, `ps_apply`, the settings record and its strings) plus two six-byte detours (package fc5edb16: 160 bytes). No pokes, no battery word, no DSP memory.

## Hardware

USB RAM trials 1 and 2 (8 December 2026, above): checks 1 to 6 reported working by the author; both trial verdicts FAIL on skipped renders under a heavy project; an A/B on one pattern then counted 1 skipped render without Play Start and 4 with it (above). Keep, power cycle, USB sync and Undo with ON (above): passed, the power cycle and the behaviour as reported by the author.

## OT UI capture evidence

Done: PROJ > MODWERK > SETTINGS with the PLAY START row, and its OFF and ON options, captured from the author's unit (`media/ot-settings-list.png`, `media/ot-play-start-options.png`; details in `media/capture.json`). Never commit firmware, dumps or cards.
