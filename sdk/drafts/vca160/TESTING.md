# VCA160 testing

Record what you ran, on which build and which unit, and what you saw. Emulator and host runs are kept apart from hardware ones.

## On the unit

Not tested in this form. Hardware tests are planned for 7 December 2026.

Upstream (octabam's README and manifest, as the author reported them, not Modwerk evidence): as dB666 on the author's MKI in his own octabam images, side-chain ducking by ear over hours of live use (October and November 2026). Those images carried octabam's KEYBUS, not the Modwerk base's key bus.

## Host gates (dsp_host, 6 December 2026)

`python3 -B verify.py` on these files, all gates passed:

| file | SHA-256 |
|---|---|
| vca160.asm | 93ac77758825ee1f1e62ca54625d1922347227c7349bfd457de719ecd85c6985 |
| vca160_ref.py | ccc4d31f5d4e8cdfe12aaedea6cc63b0ff246e091fbf4b7e95e88f476debda9a |
| manifest.py | 51b19455bc665e07eebc261a48b304c1e4ba0ff944265829a67469393b1dfb31 |
| dsp_gate.py | 4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96 |

- Decodes as written: signed products only (x0,y1 and x0,x0), no rep, no label prefix, state inside X:(r7+$00..$0b).
- Bit for bit against `vca160_ref.fixed()`: defaults, every knob at its ends, OVER knee, trig split, LFO fraction bits, two stereo renders, knob automation, garbage state before init, two seeds; KEY from this core's bus and from the other core's window (both halves, counters 0–3), all eight KEYs on eight different slots, KEY out of range, KEY with a split, a bus with no seed mark and one with a counter out of range (KEY acts as OFF).
- Exact passthrough below the threshold at OUT 0 dB and at MIX 0; silence in gives exact zeros.
- Published attack at 120:1: 15.8 ms / 6.7 ms / 2.8 ms for 10 / 20 / 30 dB over (the unit: 15 / 5 / 3 ms); release 123 dB/s (125).
- Ratios on a tone 10 dB over: +5.04 dB (2:1), +2.56 (4:1), +0.08 (120:1), −10.00 (−1:1).
- KEY T1 with a −6 dBFS key ducks a −30 dBFS tone −18.63 dB, the float law's −18.63.

## Stock flows

Not tested.

## Sound quality

Not tested: aliasing, DC, clipping and idle behaviour (npm run fx:audit not run).

## Performance

Cycle meter in dsp_host at the dearest setting (THRS 0, RATI 127, OUT 127, KEY T5 from the window, KNEE OVER): 156.4 executed instructions a sample, the worst block. Upstream's static count was 159 cycles a sample before the key sum, which adds about 70 instructions a call (about 4.5 a sample). Not measured on a unit; evidence/performance.json not written yet.
