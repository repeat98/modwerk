# Vocoder testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

Source: `vocoder.asm` SHA-256 eb3683bd9b95bde3…, `tables.py` acfab2f39d656af9…, on main at 1c300fe09 (6 Dec 2026).

## On the unit

Not tested. Hardware tests are planned for 7 December 2026 on the owner's unit (`npm run test:procedure -- vocoder`, then the edge cases below).

Edge cases to run there:

- A spoken sample on a Flex track, VOCODER on FX1 and on FX2, both DSP cores (a track of 1-4 and of 5-8); four instances at once on one core.
- NOTE locked on trigs: each trig plays its note, the next unlocked trig returns to the knob.
- Every page-1 knob under an LFO and across a scene crossfade; MIX 0 sounds exactly dry.
- Part and pattern switches, stop and start: no ringing or stale voice left behind.
- Save, reload and power-cycle a project with VOCODER on a track.
- A project that selects VOCODER on a unit without the module (falls back as stock does for a missing effect id).

## In the emulator

`python3 -B verify.py` (dsp_host, the synthetic image, no firmware), 6 Dec 2026, every gate passes:

- 1 every instruction decodes as written: products only in signed operand orders (x0,y1 · x1,y0 · y1,y0 · y0,x0 · y1,x1), no rep, no mpysu/macsu. 126 state words, inside the $84 limit.
- 2 the table: every band 0 dB at its centre, analysis bands 200 Hz to 6.4 kHz; INC is 2f/FS for every semitone; ATK and REL coefficients fall monotonically.
- 3 MIX 0 is exact passthrough, bit for bit, with every other knob automated over 0, 127 and 37 and a trig split at frame 5 of every block.
- 4 silence in is exact silence out at the defaults, the dearest setting, every knob at 0 and every knob at 127. After a noise burst the output reaches exact zero 0.105 s after it at REL 0 and 3.72 s after it at REL 127.
- 5 a sine at analysis band 1, 4 or 8's centre comes out loudest at the synthesis position SHFT puts it (SHFT −3, 0, +1, +3), with the carrier all noise.
- 6 on noise, NOTE 48 plays 130.81 Hz, NOTE 69 440 Hz, NOTE 60 with BEND +63 and −64 11.81 semitones up and 12 down, each within 0.3 %.
- 7 ATK 0 reaches half level 2.5 ms after a tone starts, ATK 127 39.9 ms. REL 0 falls 66.9 dB within 40 ms after it stops; REL 127 is 0.8 dB down 150 ms after.
- 8 a full-scale 441 Hz square at the dearest setting (REL 0) stays bounded, and the noise after it plays at the level it plays without it (−20.9 dBFS both).
- 9 two instances with different knobs each render bit for bit what they render alone; a trig split at frame 7 of every block changes the level by −0.04 dB; state filled from two seeds before init renders the same.
- 10 MIX 0, 32, 64, 96, 127 on noise: −12.7, −15.1, −17.8, −19.7, −18.8 dBFS (the wet signal on white noise is about 6 dB under the dry).

Found while building: with no input, the analysis band-passes' 24-bit states settle into limit cycles of up to a few thousand LSB (a simulation of the stored coefficients over 25 positions and six seeds: 3,842 LSB at worst with truncation, 1,914 with rounding), which kept the followers open and the carrier sounding at about −69 dBFS forever. The fix clears the analysis states once the modulator has been digitally silent for 256 blocks (93 ms); gate 4 holds it.

`python3 -B test_tables.py`: the table's layout, every band's stored coefficients within 0.01 of 0 dB at its centre and stable, the semitones and the follower coefficients.

Not tested: `verify_knob_clicks.py`, `stress_project.py`, `pressure.py` and the native card build (they need octabam's remix build with firmware); scenes, locks and the panel.

## Stock flows

Not tested. It adds an effect through the base's FX list and touches no other flow.

## Sound quality

`npm run fx:audit` at the dearest setting (NOTE 96, BEND +63, SHFT +63, NOIS 64, REL 127, MIX 64, ATK 0), renders from `verify.py --fx-audit`, 6 Dec 2026:

| signal | out dBFS | aliasing dBc | DC dBFS | rails | verdict |
|---|---|---|---|---|---|
| 1.1 kHz −12 dB | −18.0 | −18.1 | −104.9 | 0 | FAIL |
| 1.1 kHz −1 dB | −7.0 | −18.3 | −75.1 | 0 | FAIL |
| 2.7 kHz −12 dB | −18.2 | −13.3 | −106.5 | 0 | FAIL |
| 2.7 kHz −1 dB | −7.1 | −15.4 | −68.5 | 0 | FAIL |
| 5.3 kHz −12 dB | −18.0 | −12.9 | −132.8 | 0 | FAIL |
| 5.3 kHz −1 dB | −7.0 | −14.8 | −73.5 | 0 | FAIL |
| 9.1 kHz −12 dB | −18.1 | −19.0 | −132.5 | 0 | FAIL |
| 9.1 kHz −1 dB | −7.1 | −19.0 | −97.5 | 0 | FAIL |

- **Aliasing:** the audit's tone rows do not apply as written. A vocoder's wet output is the carrier, not the input tone's harmonics, so everything the carrier puts out lands in the "aliasing" and "residual" columns. What is real: the sawtooths are not band-limited, and at NOTE 96 + BEND +63 (about 4.2 kHz, the octave saw 8.4 kHz) their folded harmonics fall into the upper bands. Not measured on its own; listed under limitations. No clipping (rails 0).
- **DC:** −60 dBFS DC in leaves −66.1 dBFS after 1.5 s (−67.8 under a tone): OK.
- **Idle:** with the plan's tail lengthened to 6 s (`plan --tail 6`; REL 127 is a 1 s fall), the output is digital silence after the input stops: OK. With the default tail it read −33.4 dBFS, the 1 s release still falling.
- **Mix:** gate 10 above.
- Voicing by ear: not done.

## Performance

dsp_host's meter in `verify.py` (gate 11): 312.1 executed instructions a sample at the dearest setting with a trig split at frame 7 of every block; 307.7 at the defaults without a split. For scale, Resonator's matched benchmark measured stock SPRING REV at 314.19 worst and 257.50 unsplit; this module has not been run through `benchmark_stock_dsp.py` (it needs the remix build with firmware), so no `evidence/performance.json` yet. 531 code words, a 453-word P table, 126 state words, no buffer.

The cost per sample: ten analysis bands at 7 instructions, ten followers at 8, ten synthesis bands at 9 (band, follower read, product), about 35 for the carrier and noise, and about 30 for the input, the silence peak and the mix. Not measured on a unit: no CPU price (`npm run device:price`) and no frame-cost curve yet.
