# Drivebox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 5 December 2026: every gate passes. The engine matches `reference.py` bit for bit for every MODE at its defaults and its dearest setting, every knob swept over its range in each mode, MODE changed while playing (the fade and the swap), GATE on loud and near-silent stretches, TUBE with SAG 127 on a loud tone, a 5-frame trig split every block, a knob word with an LFO's fraction bits, a MODE word with companion bits set, garbage state before init, two seeds and two instances. Silence in is exact silence out in every mode at the defaults, the dearest setting and every knob at 0; a burst's tail ends in exact silence.

## On the unit

Not yet run on a unit.

## Performance

`python3 -B perf.py` in dsp_host, 5 December 2026: per-sample work 326 words; measured unsplit 299.2 (SAW, METAL) to 321.4 (TUBE), worst 336.5 (the moving pattern with a split of 1 frame); stress clean (eight instances, per-core peaks 1345.1 and 1316.1, 0 clobbers, 0 stray writes). 1.07x SPRING REV (314.19).
