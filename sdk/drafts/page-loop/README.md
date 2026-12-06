# Page Loop

Version 0.1.0-experimental · by Jannik Aßfalg (@repeat98) · a draft, not tested on a unit yet.

Idea: Hteah (ot-mods), via octabam's PAGE LOOP. This is Modwerk's own implementation; no code, tables or formats from either are used.

## Overview

Loop one 16-step page of one track while you work on it. In GRID RECORDING, hold PAGE and tap trig 1 to 4: the current track (audio or MIDI) loops that page while every other track plays the whole pattern. The same combo ends it, and so does a pattern or bank change. The track then lands exactly where it would have been, still in time with the rest. A message says `LOOP PAGE n`, `LOOP OFF` or `NO SUCH PAGE`.

## Controls

No knobs and no settings. One gesture:

- **PAGE held + trig 1-4** in GRID RECORDING: loop page 1-4 of the current track. The same combo again: `LOOP OFF`. Another page or another track moves the loop there (one loop at a time).

## Usage

1. Press REC for GRID RECORDING.
2. Select the track, hold PAGE and tap the trig for the page (trig 1 = steps 1-16, trig 2 = 17-32, and so on).
3. The same combo again ends the loop.

## Quick tutorial

1. Make a 64-step pattern with trigs on every page of track 1 and a steady hi-hat on track 2. Press PLAY.
2. In GRID RECORDING, select track 1, hold PAGE and tap trig 3: `LOOP PAGE 3`. Track 1 repeats steps 33-48 while the hi-hat runs on; edit trigs on that page and hear them every bar.
3. Hold PAGE and tap trig 3 again: `LOOP OFF`. Track 1 picks up where the pattern is, in time with track 2.

## Compatibility and limitations

- **Changed stock gesture.** In GRID RECORDING, PAGE held + trig 1-4 used to place a trig and flip the page when PAGE was let go. With Page Loop it is the loop switch: the trig is not placed and the page does not flip (the module sets the same flag stock's PAGE + REC/PLAY/STOP set). Why: the gesture is where a musician already holds PAGE to work on pages, it was otherwise a side effect, and no other module takes it. Only while the module is installed. PAGE on its own, PAGE + REC/PLAY/STOP (page copy, clear, paste), TRIG + PAGE (Quick Fill Trig Condition) and every gesture outside GRID RECORDING stay stock.
- One loop at a time. It stays on its track when you change tracks and keeps looping outside GRID RECORDING until you end it.
- A short last page (page 3 of a 40-step pattern) loops the steps it has. A page past the track's length says `NO SUCH PAGE`.
- With a loop on, the first step after PLAY plays the pattern's first step, not the page's; from the second step on the page loops.
- A pattern or bank change ends the loop without a message. A pattern changed while stopped does not end it.
- Play Modes maps the step after Page Loop does (Page Loop changes the step counter, Play Modes the step that plays). The two do not share a stock site; together they are untested.
- No other module or the base patches the four stock sites it uses (below).

### Timing

It keeps no clock. It acts only when the sequencer advances a track by one step, so tempo, track speed, scale, per-track length, swing and micro timing are the instrument's own. The pattern's end stays stock's: the length is compared with the true position. PLAY and restarts rewrite the step, and Page Loop takes the rewritten step as the true position.

### How it works

Each track has one step byte the sequencer reads for its trigs, locks, micro timing and LEDs. Once a step stock adds one and, at the track's length, clears it. Page Loop detours those two moments in the audio and the MIDI pass (`0x400a3d72`, `0x400a3d90`, `0x400a3e8c`, `0x400a3eb0`, OS 1.40C, guarded by SHA-256): for the looped track it keeps the true position itself and stores the page's matching step in the byte. The key comes through the base's `module_key` event. Work: a few dozen instructions per track step in the sequencer pass, and the key press.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Code and documentation by Jannik Aßfalg under the MIT licence in LICENSE. Idea: Hteah's PAGE LOOP for ot-mods (MIT), carried in octabam; Modwerk read its description only.

## Screens and audio

None yet.

## Develop

- `python3 -B sdk/drafts/page-loop/verify.py`: the host gate.
- `python3 sdk/drafts/page-loop/generate.py`: rebuild `pageloop_unit.s` after editing `pageloop.c` or `hooks.s`.
- `npm run module:dev -- page-loop` builds it and tries it on a unit over USB; `npm run module:doctor -- --draft page-loop` checks it.
