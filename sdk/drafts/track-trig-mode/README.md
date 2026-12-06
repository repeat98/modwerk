# Track Trig Mode

Version 0.1.0-experimental · by Jannik Aßfalg (@repeat98) · a draft, not tested on a unit yet.

Idea: Hteah (ot-mods), whose track-trig-mode module for octabam first kept a trig mode per track. This is Modwerk's own implementation on the Modwerk base; it uses none of that code.

## Overview

Each audio track keeps its own trig mode: CHROMATIC, SLOTS or SLICES. Play one track chromatically, flip slices on another and pick slots on a third, and the trig keys switch to the right mode as you change track. TRACKS, QUICK MUTE and DELAY CONTROL stay global, as stock has them.

## Controls

None of its own. The stock FUNC + UP / DOWN picks the trig mode, as always:

- A step between CHROMATIC, SLOTS and SLICES is kept for the track you are on.
- Changing track shows that track's kept mode, when CHROMATIC, SLOTS or SLICES is showing.
- TRACKS, QUICK MUTE and DELAY CONTROL stay on whatever track you change to, and are never kept for a track.
- Stepping out of TRACKS, QUICK MUTE or DELAY CONTROL with FUNC + UP / DOWN lands on the track's kept mode and never overwrites it. A track with nothing kept stays on the mode you stepped to.
- A track you never picked a mode on shows whatever mode is showing.

## Usage

Any audio track, with FUNC + UP / DOWN. Nothing to enable: installed, it works.

## Quick tutorial

1. On T1 hold FUNC and press DOWN until the trig keys show CHROMATIC.
2. Press T2, hold FUNC and step to SLICES.
3. Press T1: the trig keys are CHROMATIC again. Press T2: SLICES. Hold FUNC and step to QUICK MUTE: it stays on both tracks until you step out.

## Changes to stock flows

- **Changing track can change the trig mode.** For whom: anyone with the module installed, on audio tracks. Why: that is the module's whole job; a page or gesture of its own was not needed, since the stock FUNC + UP / DOWN already picks a mode. What changes: pressing a track key while CHROMATIC, SLOTS or SLICES shows switches to that track's kept mode. Opt out: remove the module. Neighbouring flows checked in the host gate only: TRACKS, QUICK MUTE, DELAY CONTROL, MIDI mode, project load.

## Compatibility and limitations

- Takes no key, draws no screen and patches no stock code: it reads stock's trig mode, current track and MIDI mode once a UI tick and writes the trig mode only when the track changes or you step out of a global mode, then calls stock's own redraw of the trig mode label and trig keys.
- Scale Quantizer, FM Synth and POLY8 act inside CHROMATIC on their own hooks; this module only decides which mode shows, so they work as before. Beat Slicer makes slices; SLICES plays them as stock does.
- MIDI mode is left alone: MIDI tracks share stock's one trig mode.
- The kept modes live in memory: a project load, a new project, a power cycle or removing the module forgets them. Saving them with the project (a file of its own beside the project) is the next step.
- Not tested on a unit yet: whether the trig keys, their LEDs and the label show the new mode at once after a track change is the first thing to check.

## Tests and measurements

See [TESTING.md](TESTING.md). `python3 -B verify.py` runs the host gate.

## Authorship and licences

Code and documentation by Jannik Aßfalg, MIT (LICENSE). Idea: Hteah (ot-mods, via octabam's track-trig-mode, MIT); no code, tables or data format of it are used. Stock memory is referenced by address only.

## Screens and audio

None: the stock trig mode display shows the track's mode.

## Develop

- `python3 -B generate.py` rebuilds `track_trig_mode_core.s` from `track_trig_mode.c` (m68k-elf-gcc); `verify.py` checks they match.
- Hear it: `npm run module:dev -- track-trig-mode`. Check it: `npm run module:doctor -- --draft track-trig-mode`.
