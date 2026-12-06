# Shift Loop: testing

**Emulator only. Nothing here has run on a Digitakt.** Until it has, Shift Loop stays experimental and out of the library.

## What was run

| | |
| --- | --- |
| Stock OS | Digitakt mk1 OS 1.54, SHA-256 `f78ba80f…3e3cf6` (as in machine.json), kept outside the repository |
| Build | `node scripts/link-image.mjs` with `core-4.4-os1.54.elemod` and `--module digitakt:shift-loop` (Shift Loop alone) |
| Emulator | digiemu revision `c1b5735` with its six pinned Unicorn patches; `emu.session.Session(..., audio=True, hle=False)`, so the audio callback drives the sequencer's tick |
| Project | the emulator's default project (pattern A01 "SUBAQUATIC"), track 1 at 1x, 16 steps |

The firmware, the builds, the emulator's cards and snapshots stay on the developer's computer.

## Host tests

`cc -std=c99 -Wall -Wextra -Werror -I src tests/test_engine.c src/engine.c` passes: at MUT 0 the register repeats after LEN shifts for every length 2–16; at MUT 100 it is inverted after LEN shifts and back after 2 × LEN; an unshift undoes a shift; the register never leaves its length; DIV shifts every 1, 2 or 4 steps; every note is in the scale and within RANGE; GATE 127 plays every step; velocities stay in 1–127; notes clamp at 127.

## Emulator results (6 December 2026)

Build with SHA-256 `0837ab4d…bef81` (the drawing of the register boxes changed after it; the screenshots are from the next build, `be654ea4…448a8f`).

1. **Opening.** Two presses of LFO 140 ms apart open the page on track 1. The page stays open while its knobs turn.
2. **The playhead.** With PLAY, `0x4199ec1c[0]` read every 400 ms: 1, 4, 7, 9, 12, 14, 1, 4, 6, 9, 12, 14, 1, 3, 6; `0x4199ebfc[0]` was each time the step after it, wrapping at 16. The transport word `0x4199ec2c` read 1 throughout.
3. **Writes, GATE OFF, MUT 0, MINPEN, RANGE 8.** Track 1's trigs were on steps 4, 5, 7, 8, 12, 13, 14 and 15 (indexes 3, 4, 6, 7, 11–14). After 6 s their NOTE bytes read 72, 65, 63, 65, 75, 70, 60, 63: the track's NOTE (60) plus 12, 5, 3, 5, 15, 10, 0, 3, all in the minor pentatonic. Steps without a trig were left as they were.
4. **A locked loop.** At MUT 0, two further 2 s passes left all sixteen NOTE bytes the same as after the first.

## Not shown

- Anything on a unit: timing against the audio, the UI task's CPU time, and whether a note written one step behind is always heard on the next pass.
- GATE on (adding and removing trigs), VEL, DIV 2 and 4, MUT above 0 while playing, LEN below 16.
- Track speeds other than 1x, per-track lengths, swing, tempo changes, pattern changes and queued patterns.
- MIDI tracks.
- SETTINGS > SHIFT LOOP (the row is built; it was not opened in the emulator).
- Saving and reloading a project after Shift Loop wrote into it.
- A double press on LFO on the stock OS, compared with this build.
- Beside other mods (Euclidean, Per-step Note Accumulator, digidice).

## Hardware test plan

On a Digitakt mk1 with OS 1.54, flashed with a private build:

1. Four trigs on track 1, open Shift Loop (LFO twice), ON, MUT 0, PLAY: the notes change on the second pass, then repeat.
2. MUT 20: notes change now and then; MUT 0 again: the loop stays.
3. GATE 64: trigs appear and disappear; GATE OFF: the trigs as they are stay.
4. Track speed 2x and 1/2x, track length 7 (per-track scale), swing 60 %: no note is late or doubled.
5. Pattern change at the loop point and a queued pattern: the next pattern is not written until it plays.
6. A MIDI track to an external synth.
7. Save, power-cycle and reload: the pattern keeps its notes; Shift Loop starts OFF.
8. SETTINGS > SHIFT LOOP opens the page; FUNC + LFO still opens the compressor.
