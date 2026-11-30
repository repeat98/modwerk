# Fuzzbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

30 November 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host` (`npm run upstream:tools`, `make setup-mac`), `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: 33 of 33 gates passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`), no label is a prefix of another, state stays inside X:(r7+$00..$4f). Bit for bit against `reference.py` in all three modes at the defaults and the dearest setting, every knob swept over its range in each mode, MODE changed while playing (the fade and the swap, and a change back before the fade ends), a 5-frame trig split every block, a knob word and a MODE word carrying an LFO's fraction bits, garbage state before init, state from two seeds, two instances with their own knobs and modes. Exact silence out for silence in, in every mode at the defaults, the dearest setting and every knob at 0; a burst's tail ends in exact silence in every mode.
- `python3 -B test_reference.py`: 12 of 12 passed (constants against their formulas, the model's silence, tails, distortion rising with DIST, VOL 64 within 9 dB of the dry level, MIX 0 within 1 LSB of dry, TONE brightening).
- Cycle meter at the dearest setting, executed instructions a sample: SUST 300.6, VINT 232.9, CLIP 233.0.

## On the unit

Not tested.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured on a unit or against stock SPRING REV under matched conditions. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
