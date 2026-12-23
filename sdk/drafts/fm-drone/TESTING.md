# FM Drone testing

## On the unit

Version 0.2.0-experimental, package SHA-256 82f87c510a5f44c8…, 23 December 2026. One MKI, development base d9b91e1c in RAM
(not the current public base), installed as a USB trial.

A Force Truly Evil played it in MEDIR, a test project, on track 5 with 8 trigs a bar and reported no faults: it sounds, PTCH
steps a semitone and shows the note, FUNC + PTCH changes octave, CHROMATIC keys are in tune, and switching the track to
FLEX and back while playing is fine.

CPU, frame interrupt load over the idle unit (23.7 %), same track and pattern: 4 voices with everything up, by distortion type: CRSH 11.4, ASYM 10.8, FOLD 10.5, HARD 10.3 points. No skipped frames.
The machine declares 14 points (`reserved[0]` and `resources.cpuPrice`), above the worst reading of this build (11.4).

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
| CHROMATIC keys | OCT 4, T1, factory settings with the modulation at 0. Locks 4, 9, 19, 44, 49, 54, 59, 64, 79 played 261.5, 277.2, 311.2, 415.5, 441.8, 465.5, 493.8, 523.5, 622.2 Hz (Flex's semitones from C5 at 64; the four detuned pairs beat around the note). | in tune (author) |
| MIDI notes | not tried; they lock PTCH in the same units as the keys | open |
| FUNC + PTCH (octave) | three turns move OCT to 4: the page shows A4 and the Part keeps it | pass (author) |
| Back to FLEX and back | FLEX's 12 default bytes come back in the Part (64 0 0 127 0 79 / 1 0 0 0 1 64, stock's); picking the drone again writes its own defaults | pass, also while playing (author) |
| Power cycle, two instances, Parts and Kits, PTCH locks | not tried | open |
