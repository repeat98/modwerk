# Scale Loom

## Overview

Scale Loom is a manual Euclidean pattern generator for Analog Four MKII OS 1.56 by dylthom, previously called Euclid Notes. It creates editable notes on an empty stopped synth track using the existing track length. Version 0.2.4-experimental has host and emulator results and author-reported project save and reload on hardware.

## Controls

The LOOM header shows the track length as STEPS. Its controls include HITS, ROT, ROOT, SCALE, O-LO, O-HI and fixed VEL. The VARY page provides V-RND, V-LO, V-HI, LEN on knob H and GENERATE on knob J. Set HITS from 0 to 64 and ROT from 0 to 63. The preview and Generate fit both to the current track length. A value like `20>8` shows the saved value on the left and the value used on this track length on the right. Lower and upper octave limits stop at each other. Both zero constrain pitches to MIDI 60–71. −3/+2 spans MIDI 24–95 within the selected scale. Velocity is fixed 1–127 or randomized between the selected bounds. LEN selects the gate length for the next generation in units of track steps, from 1/8 to 8 with a default of 1/2.

## Usage

On LOOM, **ACC** on knob A accents every second, third, or fourth hit in step order. **HOLD** on knob E shares one scale pitch across groups of one to eight hits. The rhythm strip marks the starts of its 16-step sections.

On LOOM, **STR** on knob B adds 0–127 velocity points to accented hits and defaults to 24. Accented notes are capped at 127 with fixed velocity and V-HI with randomized velocity.

To copy settings, select the destination synth track, open VARY and choose the source with FROM on knob A. Turn COPY on knob B clockwise. COPIED confirms the transfer. The destination keeps its current length and native trigs. The preferred HITS and ROT values are copied. The destination preview and Generate fit those values to its current length.

Turn RESET on knob D clockwise to restore the selected track's settings. The defaults are four hits, zero rotation, C major at octave zero, velocity 100 and a half-step gate. The track keeps its length and existing trigs.

On VARY, knob E selects the pitch mode. In SCALE mode, knob I shows **JUMP**. Set it to 1–24 semitones to cap the pitch interval between successive notes or held groups, including the last-to-first jump, or select OFF to allow any interval within the chosen scale and octave range. With a limit set, the next pitch is drawn from the reachable scale notes that leave a path back to the first note. It repeats the previous pitch if no other note fits. In FIXED mode, knob I shows **NOTE** and all hits use the selected MIDI note. Each track remembers both values when you change modes.

A single detent changes STR, HITS or ROT by one. When the panel reports multiple detents together, those turns move twice as far, within the track's limits.

Select synth track T1–T4. Cycle NOTE past the two stock pages to LOOM and VARY. Stop playback, exit recording and clear the track using stock controls before generating. VARY shows the result for the track you used.

- **GENERATED** confirms the write. In SCALE mode, when VARY shows **+ROLL**, turn J clockwise while stopped to reroll just the pitches. The current scale, octave range, HOLD and JUMP apply to the existing hit positions. Velocity, accent strength as written, and gate length are preserved.
- When VARY offers **UNDO**, stop playback, exit recording and turn J counterclockwise to remove the last generated trigs. Undo expires after a native edit to that track, a length change, a pattern or project change, or a new Generate.
- **READY** means the track is empty and ready for Generation. A stock Clear Track dismisses the previous confirmation. Exit recording to return to READY.
- **CLEAR NOTES** means the track contains note trigs. **CLEAR LOCKS** means it contains lock trigs or parameter locks. Select an empty track to keep those edits.
- **STOP FIRST** means playback is running. Press STOP before generating.
- **EXIT REC** means grid recording is armed. Exit recording before generating.
- **NO HITS** means HITS is set to zero. Increase HITS on LOOM before generating.

Generator settings are stored per project for each synth track. Save the project with the stock PROJECT menu.

## Generate a test pattern

1. Stop playback, exit recording and select an empty synth track. Set its stock length.
2. Cycle NOTE to LOOM. Choose HITS, ROT, ROOT, SCALE and octave bounds.
3. Cycle NOTE to VARY. Set PITCH, LEN and velocity.
4. Turn knob J clockwise to generate. Stop after auditioning, then turn J clockwise to reroll pitches or counterclockwise to undo.
5. Save the project through the stock controls to recall the notes and generator settings.

## Compatibility and limitations

A4 MKII OS 1.56 with the Modwerk base built from core-a4 0.5. The module uses the core-a4 0.2 SDK contract. No other module dependency, private tempo or sequencing hook. Generation requires an empty stopped synth track. Reroll requires the last untouched generation in SCALE mode. Stock project saves preserve generated notes and generator settings. The random stream stays in memory for the session. Reroll is manual and uses the same track and pattern safeguards as Undo. FX/CV pages and stock menus are emulator-tested. Removal/recovery and exhaustive hardware combinations remain untested.

## Tests and measurements

Host sanitizer and native emulator checks cover generation, velocity modes, scales and octave bounds, other-track isolation, guards, stock clear/regeneration, pattern quick-save, project save/load, cold recovery, FX/CV and stock held-trig editing. Hardware results are explicitly labelled developer-reported in TESTING.md. An apparent track-loss report was withdrawn when the developer identified the wrong track; no firmware fix was claimed.

SL16 uses 15,285 bytes of shared mod memory, including 13,337 bytes of run code and constants and 1,948 bytes of BSS. The A4B2 site build with the Modwerk base reserves 58,784 bytes including alignment, leaving 72,288 bytes free. Scale Loom adds 15,312 bytes to that core’s footprint. Project storage uses 48 bytes for four synth tracks. The module runs in the UI task. CPU cycles and whole-device utilization are unmeasured. See TESTING.md and evidence/ for exact hashes and limitations.

## Authorship and licences

Original generator, UI and tests by dylthom with Codex, GPL-3.0-or-later (LICENSE). Stock UI screenshots are unmodified emulator documentation captures of Elektron's interface; they do not claim ownership of Elektron artwork or hardware qualification.

## Screens and audio

No hardware screen captures or audio recordings are supplied. These are original black-and-white firmware-rendered emulator captures of the exact final test package:

![Rhythm, scale and octave controls.](media/final-euclid.png)
![VARY shows REROLLED after replacing pitches.](media/final-generated.png)
![VARY shows STOP FIRST when playback is running.](media/final-running-blocked.png)
