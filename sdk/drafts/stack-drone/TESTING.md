# Stack Drone testing

## On the unit

Version 0.2.0-experimental, package SHA-256 7379a539d73c8664…, 23 December 2026. One MKI, development base d9b91e1c in RAM
(not the current public base), installed as a USB trial.

A Force Truly Evil played it in MEDIR, a test project, on track 5 with 8 trigs a bar and reported no faults: it sounds, PTCH
steps a semitone and shows the note, FUNC + PTCH changes octave, CHROMATIC keys are in tune, and switching the track to
FLEX and back while playing is fine.

CPU, frame interrupt load over the idle unit (23.7 %), same track and pattern: 1 layer 11.3, 2 layers (factory) 13.0, 3 layers 15.2, everything up 16.3 points. No skipped frames.
The machine declares 17 points (`reserved[0]` and `resources.cpuPrice`), above the worst reading of this build (16.3).

With 0.1.0 and the author's own build, projects saved with the three drones loaded back as they were, and LFOs worked.

Not tested yet: MIDI notes, save and reload or power cycle with 0.2.0, several instances of the same drone, Parts and
Kits switching, parameter locks, SRC + YES on the unit, MKII, the current public base.

## Stock flows

Not compared one by one. That SRC + YES keeps PTCH was checked in the emulator.

## Performance

Not measured with the Modwerk tools yet (evidence/performance.json to add).

## Edge cases

ot_emu with the development twin 0.8.2 (MKI panel), this exact package (SHA-256 in the pull request), 22 December 2026.
The "Unit" column is the author's run of 23 December on base d9b91e1c.

| Case | Emulator | Unit |
| --- | --- | --- |
| CHROMATIC keys | OCT 4, T1, factory settings with the modulation at 0. Locks 4, 9, 19, 44, 49, 54, 59, 64, 79 played 261.2, 277.0, 155.5, 207.8, 220.0, 233.0, 493.5, 261.8, 311.0 Hz: each the note of Flex's semitone from C5 at 64, or the octave below it (SUB on, the meter took the strongest partial). | in tune (author) |
| MIDI notes | not tried; they lock PTCH in the same units as the keys | open |
| FUNC + PTCH (octave) | three turns move OCT to 4: the page shows A4 and the Part keeps it | pass (author) |
| Back to FLEX and back | FLEX's 12 default bytes come back in the Part (64 0 0 127 0 79 / 1 0 0 0 1 64, stock's); picking the drone again writes its own defaults | pass, also while playing (author) |
| Power cycle, two instances, Parts and Kits, PTCH locks | not tried | open |
