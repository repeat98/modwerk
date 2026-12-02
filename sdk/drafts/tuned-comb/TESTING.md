# Tuned Comb testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify_tuned_comb_knobs.py` (the author's FUNC-stop gate, Unicorn, no firmware), on this port's `func_stops.s` (unchanged from octabam `0b8bca2d`), 2 December 2026: all 23 checks passed (every knob's stops walked up and down, multi-detent turns, plain and pushed turns, PERSONALIZE's FUNCTION + ENCODER off, PTCH's octave steps and ends).
- `verify_tuned_comb.py` (the author's render gate in dsp_host, adapted): not run yet.

## On the unit

Not tested. The author's own runs, on his MKII in octabam builds 98 and 99 (27 November 2026, FX1 of all eight tracks), are recorded in `manifest.py`'s `proof_note` as he reported them.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
