# Phaser testing

Everything below ran on 6 December 2026 on a Mac (Apple silicon) with octabam's DSP56300 tools (`dsp_asm`, `dsp_host`, the disassembler) built locally, on draft source `engine.asm` SHA-256 `106a42324ad5d40f…`, without firmware. None of it comes from a unit or from ot_emu.

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit: `npm run test:procedure -- phaser` and the edge cases below.

Edge cases to run there:

- STGS 4, 6, 8, 12 on FX1 and on FX2, on a track of each DSP core (T1-T4, T5-T8).
- SYNC BEAT at 60, 120 and 175 BPM: one sweep a bar at SPD 48-63 should line up with the bar by ear; a tempo change while playing is followed.
- BEAT on FX1 and on FX2 of the same track (the tempo word's two places).
- FB 0 and 127 with MIX 127 on a loud loop: limiting at the ringing peaks only, no runaway.
- A parameter lock on every knob, an LFO on CENT and SPD, a scene morph of FB and MIX.
- STGS changed while a pad plays (a click is expected: the chain restarts).
- Part switch, pattern change and stop/start: no stale ringing.
- The price: `npm run device:price -- <draft .mwrm> --curve T1,T3,T6,T7`.

## Render gates (dsp_host): RENDER

`python3 -B verify.py`: **37 of 37 pass**, bit for bit against [reference.py](reference.py) (an instruction-level model on 24-bit words and a 56-bit accumulator):

- every instruction decodes as written, every product the signed x0,y1 form (two `macr`), no `rep`, no label a prefix of another, state inside X:(r7+$00..$41);
- the defaults; the dearest setting (12 stages, BEAT); every knob swept over its range at each stage count, FREE and BEAT; STGS stepped while playing, also with a trig split every block; BEAT at 30, 99, 175 and 300 BPM through all eight divisions; BEAT with no tempo word (reads 120); a knob word with an LFO's fraction bits; an STGS word with companion bits; a trig split every block; garbage state before init; the same output from state filled with two seeds; two instances, the first on an FX2 state block (tempo at r6+$13) and the second on an FX1 one (tempo at r6+$19), each with its own tempo;
- silence in is exact silence out at the defaults, the dearest setting and every knob at 0; MIX 0 is the dry track bit for bit at 12 stages, FB 127, BEAT; a burst's tail settles to 13 LSB (dearest) and 4 LSB (DEP 0, slowest FREE) after 2.5 s.

`python3 -B test_reference.py` (no tools, 18 tests, all pass): the table rounds its formula and rises; the coefficient's -90 degree point is where the formula puts it; 4/6/8/12 stages give 2/3/4/6 notches in the audio band at a still sweep; the first notch of 4 stages sits where the table says (within 0.05 octave); CENT moves the notches up; FB of either sign raises peaks by over 6 dB; FREE spans 0.042-7.8 Hz; BEAT's rate is within 0.01 % of the tempo at 60, 120, 133 and 175 BPM in all eight divisions; the slot test; an STGS change clears the chain; a full-scale input at the dearest setting stays inside the 24-bit range.

### What the first build got wrong

The first build truncated the all-pass products. A truncation error enters each stage's state with a gain of 1/(1 + c), about 100 at the bottom of the sweep, so after a burst the output sat 155 LSB (-95 dBFS) below zero and never settled (fx:audit's idle check failed at -88.5 dBFS). Rounding both products (`macr`, convergent) costs nothing and leaves a few LSB of noise; the tail gate in verify.py now holds it under 32 LSB.

## Sound quality

`npm run fx:audit -- plan`, rendered through `dsp_host` with `python3 -B verify.py --fx-audit PLAN RENDERS [KNOB=value ...]`, then `npm run fx:audit -- check`. The signals reach the effect at the level the plan gives.

Still sweep (DEP 0), no feedback (FB 64), 12 stages, MIX 127: **every check passes**.

| signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails |
| --- | --- | --- | --- | --- | --- | --- |
| 1,100 Hz -12 dB | -18.9 | -128.1 | -131.2 | -113.5 | -138.4 | 0 |
| 1,100 Hz -1 dB | -7.9 | -138.8 | <-140 | -124.4 | -138.5 | 0 |
| 2,701 Hz -12 dB | -12.9 | -135.7 | -135.3 | -119.6 | -138.4 | 0 |
| 2,701 Hz -1 dB | -1.9 | <-140 | <-140 | -130.6 | -138.5 | 0 |
| 5,301 Hz -12 dB | -18.0 | -134.4 | -129.3 | -114.3 | -138.4 | 0 |
| 5,301 Hz -1 dB | -7.0 | <-140 | -140.0 | -125.4 | -138.5 | 0 |
| 9,102 Hz -12 dB | -14.3 | <-140 | -131.4 | -118.1 | -138.4 | 0 |
| 9,102 Hz -1 dB | -3.3 | <-140 | <-140 | -129.0 | -138.5 | 0 |

Idle: digital silence. DC: -60 dBFS in, -60.0 out after 1.5 s.

Still sweep (DEP 0), FB 127: the -12 dB tones are clean (harmonics -123 to below -140 dBc). Two -1 dB tones land on a ringing peak (2,701 Hz out at -0.7 dBFS, 9,102 Hz at 0.0) and are limited at full scale (3,986 samples on the rail at 9,102 Hz): harmonics -27.7 dBc and aliasing -24.1 dBc there. That is the feedback's resonance driven by a full-scale tone; the README says so. Idle: 1 LSB (-126.4 dBFS), noted. DC: -60 dBFS in, -50.9 out (the loop's gain of 1/(1 - 0.79) at DC), inside the -45 limit.

Dearest (SPD 127 BEAT 1/16, DEP 127, FB 127, CENT 127, 12 stages): the moving sweep's sidebands read as "aliasing" (-12.5 to +3.1 dBc), as the guide warns for a modulated effect; the still-sweep runs above are the aliasing figures. Idle: -115.6 dBFS, noted ("still decaying or noisy"), within the -90 limit. DC -51 dBFS, OK.

Not run: the knob-compare (`fx:audit -- compare`), `verify_knob_clicks.py` and `octatrack-clicks.py`. Not listened to.

## Stock flows

Not tested. It adds only an FX list entry through the base; it takes no key, screen or stock site.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`:

| check | result |
| --- | --- |
| cycles | 4 x 264 = 1,056 of 3,120 per sample per core (34 %), measured 274.3 per instance |
| stock benchmark | 274.3 vs CHORUS 293.06 (0.94x); SPRING REV 314.19 (0.87x); the dearest stock effect 330.94 |
| stress | 4 per core, eight tracks, every parameter word moving, 2 s, -guard -dirty: no clobber, no hang |

Measured (executed instructions a sample, worst block): defaults (4 stages) 167.8 unsplit, 175.3 with a split; dearest (12 stages, BEAT) 264.9 and 273.7; moving 265.2 and 274.3. The stock figures are VIBRATO's record on the original image, not re-run here. The CPU price on a unit: not measured.

## Files

`engine.asm` `106a42324ad5d40f…`, `reference.py` `e1be7d5e7ae01716…` (SHA-256, first 16 hex digits).
