# Shift Loop: testing

**Run on the author's Digitakt on 10 December 2026** (builds SL04 and SL05, below), after the emulator runs. Shift Loop stays experimental until a device reviewer has looked at it.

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

## Hardware (10 December 2026)

Shift Loop 0.1.0-experimental on the author's Digitakt 1 with OS 1.54, flashed with Elektron Transfer. Core 4.4 and Shift Loop only. The unit has no USB link for Modwerk's device tools yet, so the agent read out each step and the author reported what they heard and saw; the agent could not drive or read the unit. Their words are in [evidence/hardware-testing.json](evidence/hardware-testing.json). About 30 minutes, and a MIDI-track run on 15 December, after digiemu had shown that M1's data sits where Shift Loop looks for it.

| Build | SHA-256 of the `.syx` | Shift Loop source |
| --- | --- | --- |
| SL04 | `15cb132f…f54936b0` | before the double-press fix |
| SL05 | `89469665…edf2707` | `99fe992e…ffe3c0c9` ([source identity](evidence/source-identity.json)) |

| Build | Step | Reported |
| --- | --- | --- |
| SL04 | Four trigs on track 1 (grid record), SETTINGS > SHIFT LOOP, ON, MUT 0, PLAY | the trigs take different pitches from the second pass, and the melody repeats |
| SL04 | LFO twice | **did not open the page**; SETTINGS did. The OS's double-press flag, which the emulator set, did not come; SL05 times the two presses itself (within 0.4 s) |
| SL04 | E (GATE) up, then OFF | E changes the rhythm; at OFF the rhythm stays as it is |
| SL04 | MUT 20, then 0; save, power-cycle, reload, PLAY | as expected: notes drift, then lock; the pattern comes back as saved, with Shift Loop off |
| SL05 | LFO twice opens and closes; one LFO press; FUNC + LFO | as expected: one press is the stock LFO page, FUNC + LFO the compressor |
| SL05 | Track speed 2x and 1/2x, track length 7, swing 60 % | clean: no late, doubled or wrong notes |
| SL05 | Queued pattern A02, back to A01; any lag | as expected |
| SL05 | MIDI track A (TRK + TRIG 9) on the synth's channel, trigs on 1, 5, 9, 13, LFO twice (header M1), ON, MUT 0, PLAY; MUT 20, then 0 (15 December) | as expected: four different notes from the second pass that repeat, MUT drifts, 0 locks |

The automatic procedure (`npm run test:procedure -- digitakt:shift-loop`) stops at its first step for a new Digitakt mod, because `module:doctor` asks for the load the unit run is to measure; its other steps need a USB link the Digitakt does not have.

## Not shown

- A measured CPU or DSP load: no readout on this build; only "no lag" by ear and UI.
- MUT above 0 with GATE on over many passes, VEL, DIV 2 and 4, LEN below 16 on its own.
- Tempo changes while playing, per-pattern scale mode.
- Beside other mods (Euclidean, Per-step Note Accumulator, digidice).
- OS 1.53.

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
