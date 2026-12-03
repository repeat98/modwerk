# Grainbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

1. 3 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), two RAM trials of 120 s with `npm run module:dev -- grainbox --cycles 363 --state 123 --buffer 15870 --slots fx2`, Grainbox picked on T1 FX2 and checked running, each rolled back with no crash, stall, freeze or skipped track logged. Reported: MIX 127 still sounded like a lot of the original (the dry was gone; the grains at speed 1 from 30-130 ms back shadowed the track), CLOUD D distorted (its 7-bit crush), and asked for ambient improvements. Changed, with the author's OK: CLOUD sprays over up to the whole ring and detunes one head a call by up to 15 cents; CLOUD D deep instead of crushed; squared grain fades; ACT 127 every slice; FDBK (slot 11, replacing DGRD); a stereo place per grain with WIDE. verify.py's burst gate now renders 5 s (room for FDBK and TAIL at their longest; still exact silence at the end). Three RAM trials of the ambient build (`--cycles 382 --state 130`), each rolled back clean. The author then asked to replace DIRT (not needed for ambient) with TONE, a low-pass on the grains, and for FDBK 127 to freeze the ring: done. verify.py adds a freeze case per TYPE. Two RAM trials of that build (`--cycles 372 --state 130`), rolled back clean. The author then asked for three more ambient changes: textures swell in at TAIL's rate (SPARK still plucks), grains to 130 ms (about 90 ms with a slower head, so the spray keeps an eighth of the ring), and BLUR (all-passes before the feedback point) in place of RAND, its lines taking the buffer's last 1,022 words. The first BLUR build (three stages, 414.8 worst, declared 415) was refused by the unit's loader at verify, refusal 6 RUNTIME_CYCLES; nothing was installed. BLUR went to two stages (467 and 359 samples), worst 400.8. Not yet trialled on the unit.


## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 3 December 2026: static loop 361 words; measured unsplit 351.2 to 363.6, worst 400.8 (the moving pattern with a split of 8 frames); stress clean (eight instances, per-core peaks 1575.8 and 1482.6, 0 clobbers, 0 stray writes). 1.28x SPRING REV (314.19), justified in the record.
