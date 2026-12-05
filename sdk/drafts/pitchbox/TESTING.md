# Pitchbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).

## Trials on the author's unit

5 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), 2-minute RAM trials on T1 FX2 of the test bank's A01, each rolled back and the Part reloaded after:

- The first prototype (47f058d6, two trials): "Sounds really good". That build had the crossfade bug fixed since (a silent head played inverted).
- The upgraded build (a1a2947f, two trials: the waveform-matched splice, DLY2, the drifting detune, ARP, light calls): "sounds really cool!"

