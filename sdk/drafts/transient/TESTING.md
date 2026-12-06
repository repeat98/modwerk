# Transient testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## On the unit

Not tested. Hardware tests are planned for 7 Dec 2026 on the owner's unit: `npm run test:procedure -- transient`, then by ear on a drum loop and a pad (ATCK and SUST at both ends, TIME across its range, MIX, locks and an LFO on ATCK), both FX slots, both cores, several instances, a Part switch, and the price (`npm run device:price`).

## Stock flows

Not tested. Transient is an FX insert picked from the base's FX list: it takes no key gesture, page or menu row (`uiClaims` is empty), so no stock flow is changed by design. To compare on the unit: FX1/FX2 SETUP selection, Part switch and reload, project save and load.

## Software checks (6 Dec 2026, source of this branch, macOS)

All in dsp_host from octabam's vendored tools (`~/.cache/modwerk-upstream/octabam`, `npm run upstream:tools`), on `sdk/octatrack/tools/dsp_gate.py` (sha256 `4c33a6ac…cb96`). No firmware is read.

| File | sha256 |
|---|---|
| engine.asm | `9c4ee7758f0eb9ce58f6cb0d6c8ffd8a29f1c869ad6e2ed5d9558d9a43c9c5f5` |
| reference.py | `3cff132502ffbaa5a091f2d4aacdd7b76e8297417ccf89bc6ac3a6535be2c236` |

- `python3 -B test_reference.py`: 10 tests pass. Every constant rounds its formula; exp2 within 0.01 bit of the exact function over its range and log2 within 0.01 bit; the defaults and MIX 0 are exact passthroughs; ATCK acts on onsets (> 4 dB at +63, 6.8 ms into a hit, 0 dB in the tail) and SUST on tails; TIME 127 boosts an onset more than TIME 0; the gain at 6.8 ms and 68 ms into a hit is within 0.25 dB at -1, -26 and -50 dBFS; a steady 50 Hz and 1 kHz tone at ATCK and SUST +63 varies by less than 0.1 dB; OUT +63 is +11.85 dB; the fixed-point model is within 0.3 dB of the double-precision law; silence stays silence.
- `python3 -B verify.py`: every gate passes. Decodes as written (signed `mpy`/`mac x0,y1`, no `rep`, no mpysu/macsu), no label a prefix of another, state inside `X:(r7+$00..$0d)`; bit for bit the model at the defaults, the dearest setting, every knob swept, drum hits at three levels with ATCK and SUST at the ends, a trig split every block (two cases), a knob word with an LFO's fraction bits, garbage state before init, two seeds, two instances; the defaults and MIX 0 (with every other knob at 0 and at 127) are bit-exact passthroughs; silence in is silence out at four settings.

## Sound quality

`npm run fx:audit -- plan`, rendered by `verify.py`'s `render_fx_audit` in dsp_host, then `npm run fx:audit -- check`:

- At ATCK, SUST, TIME 127, OUT 0 (unity), MIX 100: every tone ok (harmonics and aliasing below -140 dBc, residual -134 dBc at -12 dBFS and below -140 dBc at -1 dBFS), no samples on the rails, DC below -140 dBFS; idle: digital silence; -60 dBFS DC alone and under a tone passes through at about -60 dBFS (it is a gain, not a filter).
- At the manifest's dearest setting (OUT +63, about +11.85 dB): the -12 dBFS tones are ok; the -1 dBFS tones are driven past full scale and clip at the output store (aliasing -42 to -11 dBc, the audit's FAIL). This is the documented limit "a boost on a signal near full scale clips"; there is no limiter.
- Not run: the `compare` pass over knob ends, the MIX sweep and `octatrack-clicks.py`. Voicing has not been judged by ear.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`:

```
✓ record          dsp record for transient@0.1.0-experimental
✓ cycles          4 x 136 = 544 of 3120 per sample per core (17%), measured 119.6 per instance
✓ stock benchmark 119.6 vs SPRING REV 314.19 (0.38x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

Unsplit 93.0 executed instructions a sample in every case (the sample loop has no data- or knob-dependent branch); 119.6 with a 1-frame trig split, where the per-call detector runs twice a block. The stock figures are the record Fuzzbox and LOFI2 cite, not re-run here (no firmware in this checkout). Not measured on a unit: the CPU price, the frame cost and chip timing.

## Not tested

Everything on a unit: picking it, the panel, locks, LFOs, scenes and the crossfader, Part switches, both cores, several instances, a missing-module fallback, Keep and a power cycle, the sound by ear. The USB package has not been built.
