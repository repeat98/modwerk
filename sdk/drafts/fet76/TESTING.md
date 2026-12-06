# FET76 testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Render gates (computer, not hardware)

`python3 -B sdk/drafts/fet76/verify.py`, 6 Dec 2026, on this draft's `fet76.asm` (401 words, table 143), dsp_asm and dsp_host from the octabam upstream tools checkout: all gates pass.

- Bit-exact against `fet76_ref.fixed()` on a −6 dBFS tone, drums-like bursts and −12 dBFS noise (L ≠ R), 26 knob sets each: 0 LSB difference. Also a block split at frame 7 and LFO-dirty page words.
- State: the r7 block pre-filled from two seeds gives the same output as a clean one (defaults, and everything at its dearest).
- No wrap at ATK 0 with INPT/OUTP up to 127: 0 samples of the wrong sign.
- MIX 0 exact passthrough; silence in, exact zeros out.
- On the fixed-point model: ratios 4.0, 7.6, 11.0 and 17.2:1 (3 to 9 dB over threshold); ATK 0 gives no gain reduction; THD 0.26 % at 1 kHz with 10 dB of limiting at REL 0; release after a 5 ms peak 10 ms, after 1 s of limiting 280 ms at REL 64.

## On the unit

Not tested as a Modwerk package. Upstream's manifest records a by-ear report of FET76 in octabam images on an MKI since 2 Nov 2026 (upstream/modules/fet76/manifest.py); that is octabam's record, not Modwerk evidence.

## Stock flows

Not tested.

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured on a unit. Upstream's static count: 310 cycles a sample for the sample loop (401 words of code, 143 of table, no buffer). Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
