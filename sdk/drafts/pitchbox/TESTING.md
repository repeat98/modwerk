# Pitchbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

5 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passes (43). The engine matches `reference.py` bit for bit in all four modes at the defaults and the dearest setting, every knob swept in each mode, PTCH and INTV through every semitone with VOC2 full, MODE changed through all four while playing (with and without a trig split every block), FDBK full with GLID sweeping, ARP at 30, 120 and 300 BPM, with the trig bit held and with trig splits, DLY2 full then back to 0, a knob word with an LFO's fraction bits, a MODE word with companion bits, garbage state before init, two seeds, and an FX1-sized slot (dry). Not two instances: dsp_host hands every instance the same buffer. Exact silence in every mode at the defaults, the dearest setting and every knob at 0, and a burst's tail ends in exact silence with FDBK and DLY2 full (10 s rendered).
- `python3 -B test_reference.py`: 21/21 (the polynomial within 0.1 cent of 2^x for every semitone; the ring holds the longest delay; the crossfade complementary and never negative; silence; tails; MIX 0 within 1 LSB of dry; the pitch on its target (SMTH +12, -12, +7; TIGHT +12) within 2.5 dB of all the energy; VOC2 adds the second interval; DLY2 delays voice 2; ARP steps a sixteenth at 120 BPM and a trig restarts it; DTUN drifts; the splice searches within range; one full call a block under a split; a MODE change fades, swaps and clears the offsets; full feedback with both voices dies away; DLY2 slides a sample a sample; a tempo change starts the sixteenth again; no feedback while a change is pending; the splice searches outward from 0; an FX1 slot passes dry).

A fresh-session code review (5 December) found these, each fixed and covered by a test above:
- With FDBK and VOC2 both high the loop gain reached about 1.7, so the feedback never died away. The feedback is now FDBK x 0.75 x (1 - VOC2 / 2): at most about 0.84 round the loop.
- Turning DLY2 jumped voice 2's read position by hundreds of samples a call (clicks). Voice 2's delay now slides a sample a sample.
- A MODE change with FDBK up wrote the window's jump into the ring, replayed after the fade. The feedback is off while a change is pending.
- After a tempo jump ARP raced through several steps. A tempo change starts the sixteenth again.
- The splice searched from -K upward and often ran out of silent time before the middle. It searches outward from 0.
- ARP restarted at the start of a call holding a trig; it now starts at the trig's sample.
- Not changed, documented: MIX and the MODE fade hold during a trig split's short calls; ARP keeps its own sixteenths from the tempo word (no track speed or swing; the base's planned step clock for DSP effects would give it those).

Before that review, two bugs found while building: the crossfade's gain was limited only at full scale, so a silent head played inverted at full level (heard in the first prototype); and the first call seeded the pitch step into the wrong word.

## Sound quality

`npm run fx:audit` on renders from `dsp_host` of this engine (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`, the dearest setting: FDBK, VOC2, DLY2, DTUN, GLID, TONE and WIDE at 127), 5 December 2026:

- Idle is digital silence and DC passes in every mode, alone and under a tone (-54 to -57 dBFS from -60 dBFS in, limit -45). Before the feedback fix the loop raised DC to -43.5 dBFS and the tail never settled.
- The audit's harmonic and aliasing figures do not apply: it measures against the input's frequency, and a pitch shifter moves the energy away from it. At -1 dBFS with full feedback and both voices, the spiral reaches full scale and is limited there (1,000-4,400 samples a tone), by design at those settings.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`, 5 December 2026: the sample loop is 410 words; measured unsplit 402.9 to 403.6, worst 409.7 (the moving pattern with a split of 10 frames); stress clean (eight instances, per-core peaks 1,622.9 and 1,614.3, 0 clobbers, 0 stray writes). 1.30x SPRING REV (314.19), 1.24x DJ EQ (330.94), justified in the record. The base admits up to about 414 executed instructions a slot (7/4 against 726 chip cycles); a 420 declaration was refused on the unit (loader refusal 6), which is why light calls exist.

## On the unit

Not yet run through the test procedure.

## Stock flows

Not tested.

## Trials on the author's unit

5 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), 2-minute RAM trials on T1 FX2 of the test bank's A01, each rolled back and the Part reloaded after:

- The first prototype (47f058d6, two trials): "Sounds really good". That build had the crossfade bug fixed since (a silent head played inverted).
- The upgraded build (a1a2947f, two trials: the waveform-matched splice, DLY2, the drifting detune, ARP, light calls): "sounds really cool!"

