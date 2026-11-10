# S950 testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Host (10 November 2026, source of this commit)

`python3 -B verify.py`: 11 checks pass. They cover `s950_crunch` only: bypass at SRR 0 / BITS 16, the word mask and rounding, full scale, the hold at SRR 16 and 127, the same output when a buffer is split across calls, a garbage state, clamped controls, and that `s950_core.s` is what `s950.c` generates.

`npm run module:dev -- s950 --build-only` builds the runtime package (1,420 bytes of code and data, 476 of bss, 2 table records, no stock-code site).

## Emulator

Not tested.

## On the unit

Not tested. Open, in this order:

- the machine list shows S950, YES assigns it, and the Flex pool opens from its row;
- SRC shows SRR and BITS on E and F, with BITS reading 4–16;
- SRR and BITS change the sound, and SRR 0 / BITS 16 plays as FLEX at the same level (`npm run fx:audit -- compare`);
- a neighbouring Flex track with RTRG still retrigs;
- locks, LFOs and scenes on SRR and BITS;
- slices, loops and stock TSTR on an S950 track (the render leaves a packet it does not recognise untouched, so the fallback is the clean sample);
- S950 to FLEX and back while playing; save and reload; the project without the module;
- Keep, Undo and removal;
- `npm run device -- guard` in a busy pattern with S950 on all eight tracks.

## Stock flows

Not tested.

## Performance

Not measured. The render adds one pass over at most a frame's source samples per call, and one division when SRR is above 0.
