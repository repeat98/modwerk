# Tuned Comb testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify_tuned_comb_knobs.py` (the author's FUNC-stop gate, Unicorn, no firmware) passed 23 of 23 on octabam `0b8bca2d`'s `func_stops.s`, 2 December 2026. This port leaves the FUNC stops out (README, Compatibility), so neither ships here.
- `verify_tuned_comb.py` (the author's render gate in dsp_host, adapted as README.md lists), 2 December 2026: **24 passed, 0 failed.** Run in the `modwerk-source-tools` image with dsp_host built in it, on a private copy of this tree's `sdk/octabam` with every module of `sdk/octatrack/modules` and this draft as `modules/tuned-comb`, the stock OS 1.40C MAIN OS (`164f3122…`), `--shm-size=2g`. Ringbank, Void and Air Chorus were left out of that copy: issue #2533 (a scratch build overwrites a selected module's dispatch, or the next payload record, for ids past 0x1f or shared). Among the checks: MIX 0 a bit-exact passthrough; `-guard` clean on FX1, a second FX1 base and FX2; the render against the float reference on payloads A and B (max error 8.63e-04); an impulse rings at the named note within 0.40 cents over 16 settings, A#0 to A8, both FB polarities (stock's loop would be flat by up to 109 cents there); the solve following the reference block by block under jumps and under every-block modulation; FB's T60 law within 5.1 % to C7; at most 12 LSB left after a note dies; a −60 dBFS DC at the input kept out of the loop (wet under −52.5 dBFS); FX2 live and bit-identical to FX1; eight instances on one core each bit-identical to one alone.

## On the unit

Not tested. The author's own runs, on his MKII in octabam builds 98 and 99 (27 November 2026, FX1 of all eight tracks), are recorded in `manifest.py`'s `proof_note` as he reported them.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
