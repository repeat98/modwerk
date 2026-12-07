# Shimmerbox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

Nothing here ran on a unit. Every result below is from `dsp_host` (the DSP56300 emulator, on a synthetic image, no firmware) or from the Python model; neither is hardware evidence.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 6 December 2026: all 56 gates pass (cycle meter: defaults 278.4, dearest 279.6, every knob at 127 279.5, every knob swept 278.7 executed instructions a sample).

- **Decodes as written:** every instruction disassembles as written, every product is the signed `mpy`/`mac x0,y1` form, no `rep`, no label is another's prefix, the state stays in X:(r7+$00..$58), proc sets m1 and m5 back to linear before it returns, the ring's modulus is $3dfd, and the source uses only instruction forms that published effects use (no `brk`, no (Rn+Nn) addressing, no register-count `do`).
- **Bit for bit the model:** the defaults; every INTV with SHIM 100; the dearest; every knob at 127 (FRZE on from the start) and at 0; every knob swept while playing (INTV through all eight words); FRZE switched on and off while playing (64 holds, 63 does not); GLIT moved while playing (the grain's fade and swap); the quiet state entered, left by a second burst and entered again; trig splits at frames 1, 5, 8 and 15 with the knobs moving; a knob word with an LFO's fraction bits; an out-of-range INTV word (127, which plays +-OCT); garbage state before init; state from two seeds; FX2 slots at $8000 and $c000; FX1-sized slots at $1c00 and $3400, which pass the track dry word for word. The first 62 calls clear the ring and pass the track dry.
- **Silence and tails:** silence in gives exact silence out at the defaults, the dearest, every knob at 127 and every knob at 0. A half-second burst's tail ends in exact silence (FRZE off): the last non-zero word comes 6.8 s into a 14 s render at the defaults, 3.1 s into 8 s at DCY 40 and 9.0 s into 20 s at the dearest (DCY, SHIM and TONE at 127, +-OCT).
- **Bounded:** DCY, SHIM and TONE at 127 with LOW 0, on 6 s of near-full-scale noise, at every INTV: the wet stays between -11.3 and -12.0 dBFS while the noise plays, never clips, and 8 s after it stops has fallen to -89 to -111 dBFS (the falling intervals slowest).
- **FRZE:** turned on 0.5 s after a 1 s burst at the dearest, the tail reads -18.3 dBFS at 3 s and -18.2 dBFS at 15 s, never clipping; on and off while playing is bit for bit the model.
- **Buffer:** with `dsp_host -guard 0x3dfe` and every knob moving, no write outside the instance's state and the slot's first $3DFE words.

`python3 -B test_reference.py`: 19/19 (6 December 2026). The model's own tests: the ring's segments fit the slot short of +$3DFE at every SIZE; each interval's phase step gives its ratio within a cent at every GLIT window; a sine through the shifter (SHIM 0, so the voices alone) comes out at each interval's ratio (both ratios for OC+5 and +-OCT) with nothing left at the input's pitch; with SHIM full the tail of a tone carries its octave about 0.3 s after it stops and two octaves up 0.6 s after; the loop's gain is under one by design and DCY, SHIM and TONE at 127 decay once the input stops; FRZE holds the tail within 1 dB and off lets it decay; silence in, silence out; a tail ends in exact silence and goes quiet (the ring cleared), and new input wakes it; FX1 bases pass dry; the first calls clear a garbage-filled ring and pass dry; an out-of-range INTV word plays the last word; SIZE glides at most 1/4096 a block; every knob changes the sound.

## Sound quality

`npm run fx:audit` on renders from `dsp_host` (`plan --tail 6`; rendered at the knob settings named, MOD 0 so its sidebands don't read as aliasing), 6 December 2026. Not on a unit.

At the defaults with MIX 127 and MOD 0:

```
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -17.5      -20.9     -43.8     -15.0     -97.6       0  FAIL
tone-1100hz-1db            -11.2      -16.0     -36.9     -14.1     -94.1       0  FAIL
tone-2701hz-12db           -29.3      -45.2     -34.6      -5.6    -110.1       0  FAIL
tone-2701hz-1db            -20.5      -15.3     -28.1      -4.7     -67.3       0  FAIL
tone-5301hz-12db           -31.0      -93.3     -56.9     -22.3    -117.0       0  FAIL
tone-5301hz-1db            -19.2      -37.6     -20.0     -13.5     -88.2       0  FAIL
tone-9102hz-12db           -33.1      -57.1     -56.1      -7.1    -120.0       0  FAIL
tone-9102hz-1db            -22.4      -57.1     -13.8      -7.0    -106.1       0  FAIL
idle                    after the input stops: low-level tail -96.3 dBFS, still decaying or noisy  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC -123.3 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -93.0 dBFS after 1.5 s (limit -45)  OK
```

With SHIM 0 (a plain reverb, the dearest otherwise, DCY 90): harmonics -55 to -94 dBc at -12 dBFS, the 9.1 kHz tone's image 7 dB down, no rails, DC under -90 dBFS; the idle check fails because a 6 s render ends before that long tail does.

What the numbers are, read from the renders' spectra: around a tone the reverb's own modes still ring (it never reaches a steady state within the render), and fx:audit counts their sidebands as aliasing and residual; the shimmer adds pitched content on purpose, which it counts the same way, so the "aliasing" column is not a fold-back figure for this effect. The real fold-back is the half-rate stage's image at 22.05 kHz minus the tone: about 7 dB under a 9.1 kHz tone, 26 dB under 5.3 kHz and 47 dB under 2.7 kHz (the four-point midpoint), and smaller still in practice since TONE darkens the tail. No sample reached the rails; DC through the loop stays under -90 dBFS (limit -45). The idle check at the defaults reads a tail still decaying at -96 dBFS after 6 s (a long reverb, as intended); verify.py shows the same tail reaching exact silence. Voicing has not been judged by ear.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`, 6 December 2026, in dsp_host (executed instructions, not chip cycles; no stalls modelled):

- static: 275 words a sample (the head and tail plus the mean of the alternating phases: phase A's sample 255, phase B's 295).
- measured, worst block, each case unsplit and with a trig split at every position 1-15: defaults 278.4 / 282.6; moving knobs 279.9 / 284.1; the dearest at every INTV 278.4-279.6 / 282.6-283.8. Worst 284.1 (moving, split 1).
- against stock (E-Verb's record, not re-run here): 1.17x DARK REV (242.38, the closest stock reverb), 0.90x SPRING REV (314.19, the cost target for new FX), 0.86x DJ EQ (330.94, the dearest stock effect).
- stress: eight instances, four a core, on eight stems with the knobs moving and trig splits, 2 s plus a 2 s tail, `-guard 0x4000 -guard-shared -dirty 0x5a`: exit 0, 0 stray writes, 0 clobbers, per-core peaks 1138.0 and 1129.1 of 3120.

```
✓ record          dsp record for shimmerbox@0.1.0-experimental
✓ cycles          4 x 275 = 1100 of 3120 per sample per core (35%), measured 284.1 per instance
✓ stock benchmark 284.1 vs DARK REV 242.38 (1.17x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

State: 89 words of X:(r7+$00..$58) an instance (init clears them all). Buffer: 15,870 Y words of the FX2 slot (+$0000..+$3DFD).

## On the unit

Not tested.

## Stock flows

Not tested. It takes no key gesture or stock screen (uiClaims none); it is picked from the stock FX2 list, which the base shares.
