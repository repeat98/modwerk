# Pulse Drone testing

## On the unit

Version 0.1.0-experimental: this exact package has not been run on a unit yet; what follows is from an earlier build.

One MKI, 22 December 2026, development base in RAM, one track with 8 trigs a bar. Frame interrupt load over the idle
unit (23.7 %): 10.1 points at factory settings (NOIS 8 at the time), 10.8 with everything up. No skipped frames in those readings. The build measured has the same engine as this folder, before
the last changes to the SRC + YES handling and to defaults; this exact package has not run on a unit.

The machine declares a reserve of 8 points to the frame guard, set before this measurement: to be matched to it before
release.

Not tested yet: project save/reload and power cycle, several instances with different settings on both halves, Parts and
Kits switching, parameter locks and LFOs, MKII.

## Stock flows

Not compared one by one. That SRC + YES keeps PTCH was checked in the emulator.

## Performance

Not measured with the Modwerk tools yet (evidence/performance.json to add).
