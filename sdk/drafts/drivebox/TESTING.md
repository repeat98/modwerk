# Drivebox testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (not hardware evidence)

`python3 -B verify.py`, 5 December 2026, on the engine after the code review's fixes: every gate passes. The engine matches `reference.py` bit for bit for every MODE at its defaults and its dearest setting, every knob swept over its range in each mode, MODE changed while playing (the fade and the swap) and with a trig split every block (the swap waits for the fade), GATE on loud and near-silent stretches, TUBE with SAG 127 on a loud tone, a 5-frame trig split every block, a knob word with an LFO's fraction bits, a MODE word with companion bits set, garbage state before init, two seeds and two instances. Silence in is exact silence out in every mode at the defaults, the dearest setting, every knob at 0 and SAG and GATE at 127; a burst's tail ends in exact silence.

`python3 -B test_reference.py`: 21/21 (the knob sweeps' ends and shape, silence, MIX 0, LEVL 64 near the dry level, GAIN, TUBE's even harmonics, the EQ bands, TIGHT, the cabinet and PRES, the clipper band, the gate's hold, SAG, the mode fade and swap (with a split), the DC blockers cleared at a swap, HIGH and PRES never saturating, no accumulator wrap).

A fresh-session code review (5 December) found two bugs, both fixed and covered: a MODE change could swap the voicing while the effect was still at about 69 % level when a trig split shortened the fade (the swap now waits for LEVL's run to reach nothing), and going back to a biased voicing could thump from a stale DC blocker (the blockers are cleared at every swap). Its smaller points are fixed too: the gate's hold counts samples, not calls; HIGH and PRES no longer saturate together (the EQ's gains have headroom); the knob sweeps are exact at their ends (TIGHT 0 cut at 72 Hz, not the 20 Hz the README says, before).

## Sound quality

`npm run fx:audit` on renders from `dsp_host` of this engine (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`, the dearest setting: every knob at 127, MIX 96), 5 December 2026:

| Mode | Idle | DC alone / under a tone (after 1.5 s) | Aliasing, 1.1 / 2.7 / 5.3 / 9.1 kHz at -12 dBFS |
|---|---|---|---|
| CRNCH | digital silence | -72.0 / -67.9 dBFS | -22.3 / -16.4 / -12.4 / -2.5 dBc |
| SAW | digital silence | -72.0 / -65.9 dBFS | -20.3 / -15.6 / -11.4 / -2.3 dBc |
| METAL | digital silence | -72.0 / -70.5 dBFS | -19.9 / -15.2 / -11.1 / -3.6 dBc |
| TUBE | digital silence | -72.0 / -54.7 dBFS | -23.5 / -17.1 / -12.6 / -5.1 dBc |

- Idle is digital silence and DC passes in every mode, alone and under a tone (the audit's limit -45 dBFS).
- Moving the DC blocker after LEVL fixed TUBE's DC under a tone (it was -35.6 dBFS: LEVL's clip of the biased stage's lopsided output added DC after the blocker), and SAG's bias shift is now TUBE's alone, so CRNCH stays symmetric. TUBE with SAG 127 still leaves -45 to -58 dBFS of DC on loud high tones (its bias moves with the level, by design); recorded, not changed.
- Aliasing exceeds the audit's -60 dBc default in every mode, as Fuzzbox's does: a distortion driven this hard turns a tone into a near-square wave whose harmonics fold back at 44.1 kHz. The band-limit into the clipper and the two-pole cabinet soften it; oversampling would cost far more than the budget allows. The author heard it on the unit and judged the sound good; the figures are recorded here.

## On the unit

Not yet run on a unit through the test procedure. The author heard earlier builds in RAM trials (5 December, development twin 117eb07f of base ddb56b72): the first prototype (a2f871ea) "sounds good so far", the upgraded build (fa97b960: the two-pole cabinet, the clipper band, the gate's hold) "sounds great". The review fixes since have not been heard.

## Performance

`python3 -B perf.py` in dsp_host, then `npm run perf:audit -- check evidence/performance.json --stamp`, 5 December 2026: per-sample work 366 words; measured unsplit 340.1 (SAW, METAL) to 362.5 (moving), worst 377.9 (the moving pattern with a split of 1 frame); stress clean (eight instances, per-core peaks 1508.8 and 1477.7, 0 clobbers, 0 stray writes). 1.20x SPRING REV (314.19), 1.14x DJ EQ (330.94), justified in the record. The package declares 378.
