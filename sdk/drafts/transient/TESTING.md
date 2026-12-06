# Transient testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify.py` (the author's render gate, adapted to assemble the module itself), in dsp_host on this port's `transient.asm` (unchanged from octabam `ad1523f2`), 6 December 2026: every check passed. Defaults and MIX 0 are bit-exact passthroughs; a negated input gives the negated output within 3 LSB; the gain on a tone burst matches `transient_ref.py` within 0.062 dB for ATCK and SUST at both ends and ATCK with TIME 127; level independence within 0.033 dB at -18, -33 and -48 dBFS; a settled 1 kHz tone holds at +0.13 dB; a decaying tail's gain steps by at most 0.05 dB; every knob renders at 0 and 127.

## On the unit

Not tested on the Modwerk base. Ignorato's own run, on an MKII in octabam images (3 October 2026), is named in `manifest.py`'s `proof_note` as reported upstream.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
