# Hardware test plan — not yet qualified

Do not install the earlier UI-only probes. The final installation image, its hash,
and the supported A4 recovery/installation procedure must be identified before
this test starts. No hardware installation has occurred.

Use a disposable project and back up personal work first. Confirm the unit is
Analog Four MKII running stock OS 1.56. Coordinate exclusive use of the unit.

1. Verify stock playback and normal NOTE/OSC/GLOBAL controls before installation.
2. Install the exact reviewed test image through the supported A4 procedure.
3. Stop playback. Select an empty synth track. Cycle NOTE to EUCLID and GENERATE.
4. Set HITS 4 on a 64-step track, C major, both octaves 0, fixed velocity 100.
   Generate once: expect steps 1/17/33/49, pitches MIDI 60–71, half-step gates.
5. Turn Generate again: expect TRACK USED and no pattern changes.
6. Clear using stock controls; generate 20/64 with rotation and −3/+2 octaves.
   Check every note's scale membership and that other tracks are unaffected.
7. Enable random velocity, bounds 80–120; check every generated velocity.
8. Start playback on an empty track and attempt Generate: expect STOP FIRST.
9. Repeat on T2–T4, shorter lengths, NORMAL and ADVANCED scale modes. Check FX/CV
   never display generator pages and stock menus/held-trig editing remain usable.
10. Save the generated pattern/project, change it, reload, and compare all trigs,
    notes, velocities and gates. Restart and reload the project again.
11. Verify stock arpeggiator/chord defaults do not add unexpected notes; record
    the exact settings if they intentionally affect playback.
12. Follow the supported removal/recovery procedure and verify stock operation.

Record actual observations and exact image hash in TESTING.md. Emulator results
cannot establish analog output, real USB installation or power-cycle persistence.
