# Play Start testing

## Commands and exact revision

No native image, `module:verify`, or `ot_emu` run has been recorded yet. Stock guards at `0x40061822` (transport state load), `0x40061848` (pause jsr), `0x4006187c` (SEQ compare) and `0x4006188a` (seqpause jsr) match original OS 1.40C (`section_3_MAIN_OS.bin` SHA-256 `164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e`) as hashed locally; those bytes are not in this folder.

## Hardware and audio quality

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

Earlier evidence, for the PERSONALIZE build only: the 0.1.9 card started from step 1 with ON on a unit where `0x460d1aec` is 0. The four [PLAY] detours here are the same; the settings record is new and untested.

## Stock flows

Not run. Deliberate change: [PLAY] pause/continue while PLAY START is ON, documented in the README. MIDI transport, scenes, sampling, and menus this module does not own: not tested.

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

CPU price 0 % of a frame at rest (above). Memory unmeasured. Authored ROM is one ColdFire unit ([PLAY] gates, `ps_apply`, the settings record and its strings) plus four six-byte detours. No pokes, no battery word, no DSP memory.

## Hardware

USB RAM trials 1 and 2 (8 December 2026, above): checks 1 to 6 reported working by the author; both trial verdicts FAIL on skipped renders under a heavy project; an A/B on one pattern then counted 1 skipped render without Play Start and 4 with it (above). Keep, power cycle, USB sync and Undo with ON (above): passed, the power cycle and the behaviour as reported by the author.

## OT UI capture evidence

Pending: PROJ > MODWERK > SETTINGS with PLAY START open, OFF and ON. Never commit firmware, dumps or cards.
