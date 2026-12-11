# TUNED COMB for the Digitakt II

A C port of the Octatrack module [TUNED COMB](../../octatrack/modules/tuned-comb/README.md) for the Digitakt II's
sound chip: a feedback comb with a one-pole lowpass in its loop, whose loop length is solved so it rings at the
named note whatever LP and FB do. TUNED COMB is Bryan T's work (the design, the Faust prototype `comb.dsp`, the
DSP56300 code and the float reference `tuned_comb_ref.py`), contributed to octabam as pull request 1299 under
octabam's MIT licence, Copyright (c) 2026 Sam Banks. `LICENSE` is the Octatrack module's, unchanged.

The port reads the knob words itself (`"api": "params"`), fractions included. Its float model `tests/tc48.py` is the
module's definition carried to 48 kHz by meaning: notes in Hz, decays and glides in seconds.

## Knobs

| Slot | Knob | Kind | Initial | Meaning |
|---|---|---|---|---|
| 0 | PTCH | stepped, 96 words A#0..A8 | 35 (C3) | note = value x 96 / 128: 0 A#0 (29.14 Hz) .. 95 A8 (7,040 Hz); whole values only |
| 1 | FINE | bipolar | 64 | (FINE - 64) / 64 semitones, follows an LFO's fraction |
| 2 | LP | plain | 127 | the loop's one-pole: 20 kHz x 2^((LP - 127) / 16), 81 Hz at 0; 124..127 a straight line to open (as the Octatrack's table) |
| 3 | FB | bipolar | 96 | T60 = 0.05 s x 600^min(1, abs(FB - 64) / 63): 64 none, 30 s at 1 and 127; below 64 negative feedback, an octave down |
| 5 | MIX | plain | 0 | out = x + m (comb - x), m = MIX / 128, 127 = 1; glides (90 % in 6.3 ms, as on the Octatrack) |

Slot 4 and the setup page are unused. A null `params` reads the initial values.

## What differs from the Octatrack module

| Here | Octatrack | Why |
|---|---|---|
| Lines of 1,749 + 3 guard floats a channel; longest loop 1,746 | 1,533 + 3 words; 1,530 | Sized for the lowest note, A#0 with FINE 0 = A0, 1,745.45 samples at 48 kHz. The Octatrack's PTCH 0 with FINE under about 52 goes sharp (+81 c at FINE 0); here it stays in tune |
| Laws in Hz and seconds at 48 kHz | 44.1 kHz | |
| Polynomials and Newton steps for 2^x, log2, atan, sin/cos, 1/x (errors under 1e-7) | 24-bit tables | No data section, no library call; all of it in the per-block solve |
| A change: 2 pole-iteration steps, then 1 a block for 10 blocks, then frozen | 2 (or 1), then 1 a block for 6 | A DT2 block is twice as long; within 0.007 cents of the settled solve |
| Read position walks to the new length over the 32-sample block | a 16th of the way a sample | The parameters arrive a block at a time |
| The loop's input is the bus word when normal and under 2^64, else 0 | 24-bit input | A NaN or inf on the bus never enters the line |
| States flushed to 0 under 2^-24, line words written as 0 under 2^-24 | 24-bit truncation | Silence in gives exact zeros out; no subnormals |

## State, code, cost

- State: `sizeof(struct fx_tuned_comb)` = 14,112 bytes a track (the two lines are 14,016), plain data, no pointers;
  `fx_tuned_comb_init` clears all of it and does not read `params`. It is the largest block in the L2 pool, which
  the bigger effects share (sdk/effects/README.md), so the pool is 19 x 14,112 = 268,128 bytes of the L2 state range.
- Code: about 6.8 KB, no data section, no library call, no SIMD.
- Cycles a 32-sample stereo call in selsim (code in L2 is selsim with the instruction cache off, about 2x a warm
  unit): default 14,294 (code L2, state L1) / 15,853 (code L2, state L2); dearest held 14,285 / 15,829; dearest with
  a cold re-solve every block 22,089 / 24,206; with code in L1: 8,522 / 9,933 default, 11,060 / 13,439 moving.
  Not measured on a unit; the record's price stays provisional.

## Review (11 December 2026)

Passed, nothing in the port to change. Its notes:

- The dearest figure is about 1 % higher than above: a pattern with every knob jumping every block (positive
  polarity, PTCH moving, LP in the exp2 path) costs 24,394 cycles a call with code and state in L2, 13,431 with code
  in L1 (13,439 above). The block in which the effect is chosen also runs init (8,462) on a cold block, about 32.9k in
  selsim's L2 terms, once. The record's provisional price was raised to these: first 16,297 -> 24,394, each 11,901 ->
  13,439.
- Inherited from the Octatrack reference, not a port defect: at high notes with LP closed the loop's DC mode rings
  far longer than the FB law says. At A8, LP 0, FB 70 (a law T60 of about 0.09 s) a low-frequency step leaves a tail
  decaying about 8.4 dB/s (T60 about 7 s): -2.8/-7.0/-11.3/-15.5 dB at 0.5 s steps after a full-scale DC input stops,
  the same curve as the Octatrack's `tuned_comb_ref.py`. The cause is g clamped at 0.998 with b = 0.0106, so the
  slowest pole moves by about b(1-g)/(1+bgL) a sample. A change here would be a change of the effect's sound, for its
  author to decide.

## Tests

`tests/` holds the port's own checks (host gcc through ctypes): `host_test.py` (C against `tc48.py`),
`props48.py` (tails to exact silence, no NaN, inf or subnormal at any row, NaN and inf on the bus, MIX 0 dry bit
for bit, DC, init), `ot_compare.py` (`tc48.py` against `sdk/octatrack/modules/tuned-comb/tuned_comb_ref.py`: pitch,
T60, level, MIX glide), and the selsim harness `gen_vectors.py` + `sim_vectors.c` (bit for bit against the host
build). From the repository root:

```sh
D=sdk/effects/tuned-comb
mkdir -p $D/build
gcc -std=c99 -O2 -ffp-contract=off -fPIC -shared -I$D/src -o $D/build/tc48.so $D/src/fx_tuned_comb.c $D/tests/host_lib.c
python3 -B $D/tests/host_test.py $D/build/tc48.so
python3 -B $D/tests/props48.py $D/build/tc48.so
python3 -B $D/tests/ot_compare.py sdk/octatrack/modules/tuned-comb
```

The selsim harness (`gen_vectors.py > vectors.h`, then `sim_vectors.c` built for the host with `-DHOST_MAIN` and
with selcc for selsim) prints a hash a block; the two outputs must be identical. `sdk/tests/test_effects.py` runs
the effect through the dispatcher's calls on both as well.
