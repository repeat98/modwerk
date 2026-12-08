# Play Start testing

## Commands and exact revision

No native image, `module:verify`, or `ot_emu` run has been recorded yet. Stock guards at `0x40061822` (transport state load), `0x40061848` (pause jsr), `0x4006187c` (SEQ compare) and `0x4006188a` (seqpause jsr) match original OS 1.40C (`section_3_MAIN_OS.bin` SHA-256 `164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e`) as hashed locally; those bytes are not in this folder.

## Hardware and audio quality

Not tested. The author will flash a card build on an Octatrack (no USB link yet). Record tester, date, MKI/MKII, local image SHA-256, and only results they actually report.

Intended card checks (do not mark pass until reported):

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

Not run. `evidence/performance.json` is not filled with measurements. New-module `perf:audit` remains open.

## Resources

Unmeasured. Authored ROM is one ColdFire unit ([PLAY] gates, `ps_apply`, the settings record and its strings) plus four six-byte detours. No pokes, no battery word, no DSP memory.

## Hardware

Untested.

## OT UI capture evidence

Pending: PROJ > MODWERK > SETTINGS with PLAY START open, OFF and ON. Never commit firmware, dumps or cards.
