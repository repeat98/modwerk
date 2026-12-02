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

In dsp_host (emulated DSP, executed instructions, not chip cycles), 2 December 2026, in the same container and private copy as the render gate; numbers and method in `evidence/performance.json`:

- Static: `tools/build/cycle_count.py --verify`, 190 cycles a sample for the sample loop; eight a core 1,520 of 3,120 usable.
- `python3 -B modules/tuned-comb/perf.py bench` (Modwerk's tool, Vibrato's adapted): worst of 34 cases 333.44 a sample (the dearest knobs, trig split at frame 1); the moving-knob pattern 290.12 unsplit, 333.19 split; fixed knobs 237.62. Stock on the original image, same cases: COMB FILTER 107.94, SPRING REV 314.19, DJ EQ 330.94. So 1.06x SPRING REV, the cost target for new FX, and 3.1x the stock comb it improves on.
- `python3 -B modules/tuned-comb/perf.py stress --seconds 32`: sixteen instances (FX1 and FX2 of all eight tracks), three LFOs a track, every named slot redrawn each sixteenth, six trig splits, `-guard 0x4000 -guard-shared -dirty 0x5a`: no hang, 0 stray writes, 0 clobbers; per-core peak 2,292 a sample.
- `npm run perf:audit -- check`: fails one line, `lockedSlots must be at least 12`. TUNED COMB has five knobs, so a track carrying it on FX1 and FX2 has ten slots to lock; the stress locks all ten. The audit's 12 assumes an effect with six knobs a page.

Not measured on a unit yet: the CPU price, cost at rest and the frame curve (npm run device:price).
