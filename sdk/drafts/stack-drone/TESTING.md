# Stack Drone testing

## On the unit

Version 0.1.0-experimental: this exact package has not been run on a unit yet; what follows is from an earlier build.

One MKI, 22 December 2026, development base in RAM, one track with 8 trigs a bar. Frame interrupt load over the idle
unit (23.7 %): 13.7 points with 2 layers (factory), 16.0 with 3 layers, 16.9 with everything up. No skipped frames in those readings. The build measured has the same engine as this folder, before
the last changes to the SRC + YES handling and to defaults; this exact package has not run on a unit.

The machine declares a reserve of 16 points to the frame guard, the figure published for it.

A Force Truly Evil, 22 December 2026, one MKI, with their own build of the same code: projects saved with the three drones
load back with every drone as it was, and LFOs on the drones work.

Not tested yet: power cycle, several instances of the same drone on both halves, Parts and Kits switching, parameter
locks, MKII.

## Stock flows

Not compared one by one. That SRC + YES keeps PTCH was checked in the emulator.

## Performance

Not measured with the Modwerk tools yet (evidence/performance.json to add).
