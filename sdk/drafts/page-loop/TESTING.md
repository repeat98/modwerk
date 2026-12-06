# Page Loop testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify.py`, 6 December 2026: passed. The six stock guards in `manifest.py` (address, length, SHA-256) match the stock bytes Hteah's manifest names at octabam `ad1523f2`; the sites and symbols are upstream's; octabam's key-row repoint is gone; `runtime.json` subscribes `pl_key` to `module_key`; `pageloop.s` assembles with `m68k-elf-as -mcpu=54455`, every detour and runtime symbol defined, nothing undefined.
- Upstream, reported, not rerun here: octabam's `verify_page_loop.py` (8thmyth, kept in `upstream/tools/verify/`) passed under octabam's ColdFire port (MKI) with the key on octabam's layer repoint: loop on and off, the play step looping, in time on exit, other tracks untouched, a short page, a MIDI track, past the pattern's wrap, STOP and PLAY again, and a pattern change ending it.

## On the unit

Not tested. To run on a unit (planned 7 December 2026):

- The gesture: PAGE + trig 1-4 in GRID RECORDING loops that page (LOOP PAGE n), again ends it (LOOP OFF), the page does not flip and no trig is placed; a page past the end shows NO SUCH PAGE.
- The key detection: module_key takes trig 1-4 only with PAGE down and the PAGE-held layer on top (the key cache's REC entry is stock's PAGE + REC handler). Check it is current while PAGE is held, and that the trig's release is not seen by stock.
- Stock flows: PAGE + REC / PLAY / STOP, PAGE + trig 5-16, PAGE alone (page flip), trig keys outside GRID RECORDING and in LIVE RECORDING.
- In time: loop while playing, end it, the track rejoins the others; past the pattern's end; STOP and PLAY with a loop on (the known first step); pattern and bank change end it.
- Audio and MIDI tracks; a 40-step pattern's page 3; PER TRACK scale mode with a shorter track.
- Beside Quick Fill Trig Condition (TRIG held + PAGE) and Euclid; Play Modes is declared a conflict and not combined.

## Stock flows

Not tested.

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md). Expected light: the key handler runs on a trig press; the sequencer detours add two compares per track step, and a short shadow update for the one looped track.
