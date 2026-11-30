# Fuzzbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

30 November 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host` (`npm run upstream:tools`, `make setup-mac`), `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: 33 of 33 gates passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`), no label is a prefix of another, state stays inside X:(r7+$00..$4f). Bit for bit against `reference.py` in all three modes at the defaults and the dearest setting, every knob swept over its range in each mode, MODE changed while playing (the fade and the swap, and a change back before the fade ends), a 5-frame trig split every block, a knob word and a MODE word carrying an LFO's fraction bits, garbage state before init, state from two seeds, two instances with their own knobs and modes. Exact silence out for silence in, in every mode at the defaults, the dearest setting and every knob at 0; a burst's tail ends in exact silence in every mode.
- `python3 -B test_reference.py`: 12 of 12 passed (constants against their formulas, the model's silence, tails, harmonic distortion rising with DIST, VOL's fourth-power taper, MIX 0 within 1 LSB of dry, TONE brightening).
- Cycle meter at the dearest setting, executed instructions a sample: SUST 300.8, VINT 233.1, CLIP 233.1 (re-run after every change; 33 of 33 each time).

## On the unit

30 November 2026, the author's Octatrack (OS 1.40C, Modwerk base ddb56b72, 24 kept modules), each build tried as a RAM trial with `npm run module:dev -- fuzzbox --socket /tmp/modwerk-share.sock --cycles 301 --cycles-kind executed --state 80 --buffer 0` through `npm run device -- serve --share`, rolled back after each (inventory read before and after: the same 24 modules).

- The draft builder's placeholder of 600 modeled cycles was refused at verify (loader refusal 6, `RUNTIME_CYCLES`, as TEST_PROCEDURE.md step 3 says); with the measured 301 executed cycles and 80 state words it installed (handle 26) and ran.
- Listening, reported by the author (not observed by the agent): aliasing at high DIST acceptable by ear; no clicks on knob moves, MODE changes or Part and pattern changes; after tuning, VOL 64 level with the dry track, VINT and CLIP distinct, every mode good. The tuning, in order: VOL squared to fourth-power taper (VOL 32 had matched dry), VINT low cut 40 to 130 to 80 Hz (boomy, then thin), linear DIST gain curve for more crunch, VINT more bias and CLIP a harder knee and 350 Hz low cut (the two sounded alike), VINT's 5 kHz band-limit back and bias 0.4 (muddy at 3.2 kHz and 0.45). The last build heard is commit 5e973eaf.
- The agent saw FX1: Fuzzbox on the unit's screen (USB screenshot) with DIST, TONE, VOL and MIX.
- The test procedure (`npm run test:procedure -- fuzzbox`) has not run yet.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

`npm run fx:audit` on renders from `dsp_host` (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`), before the tuning above; to be measured again on the final build. DC and idle passed in every mode (digital silence after the input stops; -60 dBFS DC in settles). Aliasing exceeded the audit's -60 dBc default in every mode at the dearest setting (-7 to -27 dBc on the 1.1-9.1 kHz tones), and SUST at DIST 32-64 (-7 to -15 dBc): a fuzz driven this hard turns a tone into a near-square wave whose harmonics fold back at 44.1 kHz. A float prototype found 2x oversampling worth only 7-9 dB for about +80-100 instructions a sample, and cheaper changes 0-6 dB; the author heard it on the unit and judged it acceptable, so none was added. SUST at VOL 127 sat on the store limit before VOL was rescaled.

## Performance

Not measured on a unit or against stock SPRING REV under matched conditions. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
