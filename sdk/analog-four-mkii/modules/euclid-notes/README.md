# Euclid Notes

## Overview

Minimal manual Euclidean pattern generator for Analog Four MKII OS 1.56, by dylthom. It creates ordinary native notes on an empty stopped synth track, using the existing track length. The developer reports functional tests on EU01, version 0.1.0-experimental. CPU load and full release qualification remain pending.

## Controls

EUCLID shows read-only STEPS, HITS, ROT, ROOT, SCALE, O-LO, O-HI and fixed VEL. GENERATE provides V-RND, V-LO, V-HI and knob J GENERATE (clockwise once). HITS runs from zero to the stock track length. ROT shifts positions within that length. Lower and upper octave limits stop at each other. Both zero constrain pitches to MIDI 60–71; −3/+2 spans MIDI 24–95 within the selected scale. Velocity is fixed 1–127 or randomized between the selected bounds. Gate length is fixed at half a step.

## Usage

Select synth track T1–T4. Cycle NOTE past the two stock pages to EUCLID, then GENERATE. Stop playback and clear the track using stock controls before generating. TRACK USED refuses note or lock trigs; STOP FIRST refuses running transport. GENERATED confirms the write. Use stock NOTE for ordinary held-trig editing. Save the notes through normal A4 pattern/project saving; generator controls are session-only.

## Generate a test pattern

1. Stop playback and select an empty synth track. Set its stock length.
2. Cycle NOTE to EUCLID. Choose HITS, ROT, ROOT, SCALE and octave bounds.
3. Cycle NOTE to GENERATE. Choose fixed or bounded random velocity.
4. Turn knob J clockwise once, then play. Clear the track before generating again.
5. Save the generated pattern/project through stock controls; generator settings are session-only.

## Compatibility and limitations

A4 MKII OS 1.56 with pinned core-a4 0.2 only. No other module dependency, private tempo or sequencing hook. Requires an empty stopped synth track. Generated note data persists through stock saving; generator settings and random-stream continuation do not. No automatic rerolls, variation percentages or separate reroll actions. FX/CV pages and stock menus are emulator-tested. Removal/recovery and exhaustive hardware combinations remain untested. Current browser builder lacks pinned A4 package support.

## Tests and measurements

Host sanitizer and native emulator checks cover generation, velocity modes, scales and octave bounds, other-track isolation, guards, stock clear/regeneration, pattern quick-save, project save/load, cold recovery, FX/CV and stock held-trig editing. Hardware results are explicitly labelled developer-reported in TESTING.md. An apparent track-loss report was withdrawn when the developer identified the wrong track; no firmware fix was claimed.

The module uses 9,083 bytes of shared mod memory: 8,135 bytes of run code/constants, no fast SRAM, and 948 bytes of BSS. The core plus module uses 18,200 bytes including alignment out of 131,072 bytes (13.89%), leaving 112,872 bytes. Static review found no audio-render work; CPU cycles and whole-device utilization have not been measured. See TESTING.md and evidence/ for exact hashes and limitations. Firmware, snapshots and built images remain local and uncommitted.

## Authorship and licences

Original generator, UI and tests by dylthom with Codex, GPL-3.0-or-later (LICENSE). Stock UI screenshots are unmodified emulator documentation captures of Elektron's interface; they do not claim ownership of Elektron artwork or hardware qualification.

## Screens and audio

No hardware screen captures or audio recordings are supplied. These are original black-and-white firmware-rendered emulator captures of the exact final test package:

![Rhythm, scale and octave controls.](media/final-euclid.png)
![Generation confirmed on an empty stopped track.](media/final-generated.png)
![Generation refused while transport runs.](media/final-running-blocked.png)
