# Euclid Notes — minimal manual generator

Development build for Analog Four MKII OS 1.56, by dylthom. Native package compilation passes. Integrated emulator generation, clear/regeneration, save/reload and compatibility checks pass. Initial user-reported hardware generation, protection, saving/restart and track-isolation checks passed; full qualification and publication remain pending.

Select an empty synth track T1–T4 and stop playback. Cycle NOTE past its two stock pages to EUCLID, then GENERATE. The first page provides the existing track length (read-only), HITS, ROT, ROOT, SCALE, lower and upper octave limits, and fixed VEL. The second provides V-RND, V-LO, V-HI and GENERATE (knob J, turn clockwise).

Set the controls, then turn GENERATE clockwise once. `STOP FIRST` means transport is running; `TRACK USED` means the track contains note or lock trigs. `GENERATED` confirms the write. Clear the track through stock controls before generating another pattern. The generator uses the existing track length and a fixed half-step gate. Both octave bounds at zero keep pitches in MIDI 60–71; −3/+2 spans MIDI 24–95, restricted to the selected scale.

Generated notes and velocities are ordinary stock pattern data; use normal A4 saving. Generator controls are session-only. Automatic reroll, variation percentages, separate reroll actions, generator-setting persistence and exact random-stream restoration are excluded.

No render hook or private sequencer clock is used. Stock playback owns timing and note lifetimes. Source build uses pinned core-a4 0.2. The standalone module package measures 8,135 B code/constants plus 948 B BSS (9,083 B before alignment, core and stack). The exact EU01 image uses 18,200 B including core/alignment, 13.89% of the shared 131,072 B. Stack headroom remains unmeasured.

Historical research evidence and tests in TESTING.md predate the reduced interface; they do not qualify this integrated build. GPL-3.0-or-later; original code by dylthom with Codex.

For ordinary held-trig editing, cycle back to the stock NOTE page. Generator pages do not provide native trig-parameter editing.
