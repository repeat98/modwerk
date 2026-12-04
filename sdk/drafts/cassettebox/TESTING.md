# Cassettebox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 4 December 2026: every gate passes. The engine matches `reference.py` bit for bit at every DECK (its defaults, its dearest, every knob at 127), each knob alone at 127, every knob swept, AGE wearing the tape for 12 s, a trig split every block, an LFO's fraction bits, garbage state, two seeds and an FX1-sized slot. MIX 0 is the track exactly, 256 samples late. With HISS and DUST at 0, silence in gives exact silence out and a burst's tail ends in exact silence at every DECK. `python3 -B test_reference.py`: 15/15.

## On the unit

Not tested.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 4 December 2026: static loop 219 words; measured unsplit 235.9 to 236.4, worst 270.6 (the dearest POCKET setting with a split of 1 frame); stress clean (eight instances, per-core peaks 1081.6 and 1011.6, 0 clobbers, 0 stray writes). 0.86x SPRING REV (314.19).
