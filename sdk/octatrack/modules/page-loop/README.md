# Page Loop

Version 0.1.0-experimental · by Hteah · a draft, run on the owner's MKII (test procedure steps 6 to 11, 7 and 8 December 2026), not yet listened to. Upstream (reported): octabam's emulator gate passed on an MKI image; upstream reports it run on an Octatrack MKI.

## Overview

Loop one 16-step page of one track while you work on it, the way newer Elektron machines can. In GRID RECORDING hold PAGE and press trig 1 to 4: the current track (audio or MIDI) loops that page while every other track plays the full pattern. The same combo again ends it; so does a pattern or bank change. When it ends, the track is exactly where it would have been, still in time with the rest. The message line says LOOP PAGE n, LOOP OFF or NO SUCH PAGE.

## Controls

None. The gesture is PAGE + trig 1-4 in GRID RECORDING.

## Usage

1. Select the track and press REC for GRID RECORDING.
2. Hold PAGE and press trig 1, 2, 3 or 4: that page of the current track loops.
3. Hold PAGE and press the same trig again: LOOP OFF.

- One loop at a time. Looping another track or page ends the first one. The loop stays on its track when you switch tracks, and keeps looping outside GRID RECORDING until you end it.
- A short last page (page 3 of a 40-step pattern) loops the steps it has. A page past the pattern's end shows NO SUCH PAGE.
- In PER TRACK scale mode an audio track's own length counts; a MIDI track uses the pattern's.

## Quick tutorial

1. Make a 64-step pattern, put trigs on steps 1 and 18 of track 1, and press PLAY.
2. Press REC, hold PAGE and press trig 2: track 1 loops steps 17-32, so step 18 plays every 16 steps while the other tracks play all 64.
3. Hold PAGE and press trig 2 again: track 1 plays the whole pattern again, on the step it would have been on.

## Changes to stock flows

- On stock, PAGE + trig in GRID RECORDING places a trig and flips the page on release. With Page Loop, PAGE + trig 1-4 there is the loop switch and the page does not flip. It is the gesture upstream chose; Page Loop has no page of its own to put a switch on. Remove the module to get stock's combo back.
- PAGE + REC, PLAY and STOP (page copy, clear and paste) and PAGE + trig 5-16 are unchanged. Outside GRID RECORDING the trig keys are stock's.

## Compatibility and limitations

- OS 1.40C. It claims the gesture PAGE + trig in GRID RECORDING (`key:PAGE+TRIG`).
- **Play Modes:** declared a conflict. Both change which step a track plays (Page Loop writes the track's play step, Play Modes maps it), so a looped track would follow its play mode instead of its page.
- **Known limit:** with a loop on, the first step after PLAY plays step 1 of the pattern, not the page's first step. The sequencer builds each track's next trig one step ahead, and the first one is built while stopped; from the second step on the page loops. Starting the loop while playing has no such step.
- Nothing is saved: the loop ends with a pattern or bank change and is gone after a power cycle.

## How it works

The key comes through the base's key event (`module_key`): the module takes trig 1-4 only in GRID RECORDING while PAGE is down and stock's PAGE-held keys are on top, and takes the release of a press it took. Everywhere else the keys are stock's.

Each track's play step is its position: the sequencer adds one per step and clears it at the track's length. For the looped track the module keeps the true position in a shadow and stores the page's step in its place; the length compare still sees the true position, so the pattern's end is stock's. Six sequencer instructions have no base hook and are patched by the module, each guarded by its address, length and SHA-256: the step advance and the wrap (audio and MIDI) and the transport start (audio and MIDI). The sequencer-side code only reads and writes the module's own data and the step bytes.

## Screens and audio

No page of its own. Captured from the unit's LCD over USB on 8 December 2026 (media/capture.json): LOOP PAGE 1, LOOP OFF and NO SUCH PAGE.

![Octatrack pattern screen on track 4, playing, with the message LOOP PAGE 1.](media/page-loop-loop-page.png)

In GRID RECORDING, hold PAGE and press trig 1: the pattern loops page 1 and the screen says LOOP PAGE 1.

![Octatrack pattern screen on track 4, playing, with the message LOOP OFF.](media/page-loop-loop-off.png)

Hold PAGE and press the same trig again to end the loop: LOOP OFF.

![Octatrack pattern screen on track 4 with the message NO SUCH PAGE.](media/page-loop-no-such-page.png)

A page past the pattern's end is refused: PAGE + trig 4 on a 16-step pattern says NO SUCH PAGE.

## Tests and measurements

On the owner's MKII (a development twin of base 0.8.5, RAM boot) steps 6 to 10 of the test procedure passed on 7 December 2026, and step 11 by hand on 8 December: LOOP PAGE 1, LOOP OFF and NO SUCH PAGE while playing. Nobody has listened to it, kept it or power-cycled the unit with it yet (step 12). Details in [TESTING.md](TESTING.md).

## Authorship and licences

Page Loop is Hteah's module, from [Hteah/ot-mods](https://github.com/Hteah/ot-mods), under the MIT licence in LICENSE (Copyright (c) 2026 Hteah). 8thmyth prepared it for octabam and wrote its emulator gate. Modwerk imports it from octabam at `ad1523f2` (octabam's MIT licence, Copyright (c) 2026 Sam Banks, in `upstream/LICENSE`). Hteah's original files are in `upstream/`. Modwerk changed how the keys are read and how the stock sites are declared; the module's behaviour is Hteah's.

## Develop

- `python3 -B verify.py`: the host gate (the guards against upstream's stock bytes, the unit assembles).
- `npm run module:dev -- page-loop` builds it and tries it on your unit over USB.
- `npm run module:doctor -- --draft page-loop` checks it.
