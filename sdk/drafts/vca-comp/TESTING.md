# VCA Comp testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested. Hardware tests are planned for 7 Dec 2026 on the owner's unit: `npm run module:dev -- vca-comp`, then `npm run test:procedure -- vca-comp`, and by hand:

- Every knob at both ends on a drum loop, FX1 and FX2, a track on each core (T1 and T5).
- MIX 0 sounds exactly like the effect off; THRS 127 at OUT 0 on a quiet track does too.
- KNEE HARD and SOFT, the defaults heard, parameter locks and an LFO on THRS and MIX (no clicks).
- KEY T1-T8 with RINGMOD SC also in use on a Part (so the base runs the key bus): a kick on T1 ducks a bass on T2 (same core) and on T5 (other core); without it, KEY behaves as SELF.
- Part and pattern switches, stop and start, and a Keep then a power cycle.
- The price: `npm run device:price -- --curve T1,T3,T6,T7`.

## Stock flows

Not tested. The module adds only an effect to the base's FX lists and takes no key gesture or screen.

## In dsp_host (6 Dec 2026, this draft's engine.asm)

`python3 -B verify.py`, dsp_asm and dsp_host from the upstream tools checkout: all gates pass.

- Decodes as written (signed `mpy/mac x0,y1` only, no rep, no mpysu); state only in X:(r7+$00..$06).
- Bit for bit `reference.py`: defaults, the dearest setting, HARD and SOFT on a rising tone, OUT at both ends, every knob swept, a trig split every block, LFO fraction bits on THRS, KNEE's word with slot 7's bits, garbage state, two seeds, two instances.
- The key, with the bus planted in the image as the base's tap leaves it, the key track's slot alone carrying audio and every other slot silent (so a wrong track or generation would hear nothing, and a gate checks the key pushes the track down): T1 keyed by T2 (this core's bus), T1 by T6 and T7 by T3 (the other core's window), T5 by T8, KEY changes with a split every block; a bus with no seed mark keys the track itself, identical to SELF.
- MIX 0 is the input bit for bit, even at the hardest setting; below the threshold at OUT 0 so is MIX 64.
- Silence in is silence out at the defaults, the dearest setting, every knob at 0 and OUT 127.
- Cost: 76.1 executed instructions a sample at the dearest setting (the cycle meter, the worst block).

`python3 -B test_reference.py` (no tools): the constants match their formulas and the asm; the static curve (unity below the threshold, the ratio within 0.15 dB at 20 dB over, the soft knee's -1.25 dB at the threshold, OUT's ends); a loud tone is compressed; the gain recovers at 120 ± 25 dB a second; a key from the bus pushes a quiet track down; silence.

## Sound quality

`npm run fx:audit` on 6 Dec 2026, rendered in dsp_host by `python3 -B verify.py --fx-audit PLAN RENDERS` at the dearest setting (THRS 0, RATI 127, OUT 127, KEY SELF, MIX 64, SOFT): no check failed.

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -16.6     -109.1    -117.6     -84.2     <-140       0  ok
tone-1100hz-1db             -6.6     -119.2    -116.8     -93.7     <-140       0  ok
tone-2701hz-12db           -16.6     -123.8     -88.5     -93.2     <-140       0  ok
tone-2701hz-1db             -6.6     -133.9     -98.5    -103.2     <-140       0  ok
tone-5301hz-12db           -16.6     -137.1    -120.9     -94.9     <-140       0  ok
tone-5301hz-1db             -6.6     -132.9     <-140    -102.4     <-140       0  ok
tone-9102hz-12db           -16.6      <-140    -120.1     -99.8     <-140       0  ok
tone-9102hz-1db             -6.6      <-140    -131.9    -105.5     <-140       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -45.5 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -65.8 dBFS after 1.5 s (limit -45)  OK
```

The DC row is OUT's +19.7 dB make-up on a DC level under the threshold, not a loop: the effect has no feedback. The knob-by-knob `compare` and the MIX sweep have not been run. Voicing has not been judged by ear.

## Performance

Not measured beyond the dsp_host meter above: no `evidence/performance.json`, no `npm run perf:audit`, no SPRING REV benchmark, no CPU price on a unit.
