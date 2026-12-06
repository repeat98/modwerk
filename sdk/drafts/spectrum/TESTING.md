# Spectrum testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Render gates (computer, not hardware)

`python3 -B sdk/drafts/spectrum/verify.py`, 6 Dec 2026, on this draft's `spectrum.asm` (987 words, P table 33), dsp_asm and dsp_host from the octabam upstream tools checkout: all 54 gates pass.

- Identity: LADR, SEM and ISO render bit-identical to upstream's `spectrum.asm` at ad1523f2 (its VOWL tables in the P table, FX1) on stereo noise over six knob sets each: 0 LSB difference.
- FX2: an FX2 instance renders the same as an FX1 one in all three modes (upstream ran FX2 as a dry pass). MODE 3, an octabam VOWL Part, renders as SEM.
- State: the whole r7 block pre-filled from two seeds gives the same output as a clean one, in all three modes at rest and at their dearest.
- Upstream's gates, VOWL's and FX1-only's removed: the defaults are an exact passthrough; LP 12.1 dB/oct at FREQ 30; SEM's HP and BP block DC, SHPE 0..127 holds a tone at the cutoff within 0.5 dB; ISO tracks `capacitor2_ref.py` (mean error under 0.02, level within 1 dB) at three settings; ENV and LDP move the cutoff; the BP peak sits on the FREQ taper; RES 127 stays below full scale and lets go after a clipping burst; LADR is a 4-pole with resonance rising with RES; every knob at both ends renders.

## On the unit

Not tested as a Modwerk package. Reported upstream (upstream/modules/spectrum/manifest.py, octabam's record, not Modwerk evidence): loaded on demand on an MKII in the 15 Nov 2026 runs, 12 of 12 without a stall, 251 loads; FX1 only, with VOWL.

## Stock flows

Not tested.

## Sound quality

Not tested: no aliasing, DC, clipping or idle check with npm run fx:audit yet (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Upstream priced its station on VOWL, which is gone; ISO is now the dearest loop. Listing it needs evidence/performance.json (npm run perf:audit -- template dsp, docs/MODULE_PERFORMANCE.md) and a CPU price from a unit.
