# Wavebox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## The reference model

`python3 test_reference.py`: 31 tests pass (5 December 2026). They cover the tables (shape, 8-bit range, every wave
normalised, DC removed, each table a sweep), pitch (C3 heard at 130.8 Hz, semitone, octave, cents, the extremes in
range), the scan (EVOL 0 holds, FWD and RAND stay in the window, PING turns, a moved WAVE pulls the scan along, an
octave up evolves twice as fast, RTRG), the modes (level, GRIT 8-bit, LOFI pairs at 6 bits, SMTH smoother, GRIT's wave
changing only at a cycle's start), SUB (an octave down, no clipping at full) and GRAB (it follows the sample, a silent
slice repeats the wave before, an all-silent or 3-sample sample, the slice ends joined, the USER table plays).

Bugs the tests found while writing: C3 was an octave high (A4 taken as note 57), and ORGN's registrations repeated
every nine waves.

## On the unit

Not tested: it waits on the base's source-stage hook.

## Stock flows

Not tested.

## Performance

Not measured. The DSP voice's cost will be measured once it exists.
