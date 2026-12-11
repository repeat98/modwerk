# VIBRATO for the Digitakt II sound chip (C port, Selache)

A C port of the Octatrack module `sdk/octatrack/modules/vibrato` (0.1.0-experimental; Bryan T's design and his SPD
and DEP glide, octabam's MIT licence, Copyright (c) 2026 Sam Banks) for the ADSP-21569: 32-bit float, 48 kHz, one
32-frame stereo block a call. The module's `vibrato_ref.py` is the specification; `tests/vibrato_dt2.py` carries it
to 48 kHz and is the port's own reference. Same licence (MIT). `LICENSE` is the port's own notice (what this
folder is, who made which part; the port's files Copyright (c) 2026 repeat98, as the other ports) followed by
octabam's MIT text unchanged. Ported and reviewed on 11 December 2026.

## Files

| File | What it is |
|---|---|
| `src/fx_vibrato.h`, `src/fx_vibrato.c` | The port. `fx_vibrato_init`, `fx_vibrato_set`, `fx_vibrato_set_word`, `fx_vibrato` as the other ports name them; `fx_vibrato_start(state, params)` and `fx_vibrato_run(bus, state, params)` for the insert contract (`init` and `c` of `Dt2InsertEffect`) |
| `src/fx_vibrato_tables.h` | Generated: the knob tables and constants at 48 kHz (and 44.1 kHz for the tests) |
| `tests/gen_tables.py` | Writes the tables from the model's `Consts` |
| `tests/vibrato_dt2.py` | The DT2 reference model (Python floats, any FS; 48 kHz the port's) |
| `tests/build_host.sh`, `tests/host_run.c`, `tests/vblib.py` | Checks the tables are current and builds the port for the host (`build/vb48.so`, `build/vb44.so`); the ctypes driver |
| `tests/test_host.py` | The C build (host gcc) against the model, 48 and 44.1 kHz |
| `tests/diag_delay.py` | Where port and model differ: the taps' delays and MIX's run, call by call |
| `tests/compare_ot.py` | The DT2 model against the Octatrack's `vibrato_ref.py` (imported read-only) by meaning |
| `tests/props.py` | Silence, NaN/Inf/subnormal, bounds, exact dry, exact delay, the insert entries |
| `tests/vectors.c` | One program under selsim and host gcc; the printouts must be identical |
| `tests/sim_bench.c` | Cycles a call under selsim, by difference (see "Costs") |

From this folder:

```sh
tests/build_host.sh
cd tests
python3 -B test_host.py && python3 -B test_host.py 44100 && python3 -B props.py
python3 -B compare_ot.py ../../../octatrack/modules/vibrato
```

`sdk/tests/test_effects.py` runs the effect on the host and under selsim through the dispatcher's calls, bit for bit.
The two independent reviews' own test programs (sanitizer builds, an asserting copy of the port, the rounding-mode
sweep) ran outside the repository; their results are below.

## Parameter slots

Each slot takes a word as stock's (value << 8, fraction bits under an LFO; `fx_vibrato_set` takes 0..127). Words
are clamped to 0 .. 127 << 8 | 255; slots 4 and 7-11 are ignored.

| Slot | Label | Range, default | What the number means |
|---|---|---|---|
| 0 | SPD | 0-127, 80 | LFO rate 0.25 x 2^(3k/64) Hz read from 33 table entries (k = 0, 4, .. 128) and interpolated: 0.250 Hz at 0, 2.000 at 64, 3.364 at 80, 5.312 at 94, 15.51 at 127. Glides (two one-poles, 11.6 ms each) |
| 1 | DEP | 0-127, 48 | Peak pitch deviation 100 (k/127)^2 cents: 14 at 48, 25 at 64, 100 at 127 (SQR: a whole tone between its two notes). The delay's slope dev = tanh(cents ln2/1200). Glides like SPD. Swing H = dev x samples-a-cycle x FAC (SINE 1/2pi, TRI 1/8, SQR and RND 1/4), capped at 544.2 samples (11.34 ms, the Octatrack's 500 samples) |
| 2 | SLEW | 0-127, 0 | A one-pole on each knot's offset with time constant k/512 of a cycle (127: a quarter cycle); 0 is none |
| 3 | WID | 0-127, 0 | Periodic shapes: R leads L by k/256 of a cycle (64 a quarter, 127 nearly opposite). RND: R's random pitch is n1 + (k/128)(n2 - n1) |
| 5 | MIX | 0-127, 127 | Wet amount k/128; 127 is exactly 1. out = m wet + (1 - m) dry, so 0 is the dry input and 127 the wet, bit for bit. Glides (2.9 ms), snapped within 128/2^23 |
| 6 | SHP | SINE, TRI, SQR, RND; SINE | value x 4 / 128 (0-31 SINE, 32-63 TRI, 64-95 SQR, 96-127 RND), as DT2_FX_STEPPED zones. A change ducks the wet to dry (5.8 ms), switches once MIX's run is on 0, snaps the knots to the new shape, and fades back |

These are the record in `fx-fixture.c` (`dt2_fx_vibrato`: main 0-3 and 5, setup 0 = slot 6), unchanged.

## What differs from the Octatrack module, and why

- **48 kHz, time kept in seconds.** INC and PER tables are made at 48 kHz from the same Hz law; the swing cap
  (500 samples) and the clamp (1,016) stay 11.34 ms and 23.04 ms (544.2 and 1,105.9 samples), so the line is
  1,112 samples a channel instead of 1,024. Knots stay 16 samples apart (two a call; 0.333 ms instead of 0.363).
  Per-block constants are rescaled to keep their time: the knob glide 1 - (31/32)^(44100/48000) a block, MIX's
  run 1 - (7/8)^(44100/48000) a block, the duck's step 0x80000 x 44100/48000. Dimensionless numbers (the walk's
  limit max(1.5 dev, 0.006) a sample, the 1/16 lookahead, SLEW per cycle, RND's slope per cycle) are unchanged.
- **DMIN stays 2 samples** (42 us instead of 45 us): it only keeps the tap off the sample being written.
- **Float, not Q23.** Phase is a 32-bit word (the Octatrack: Q23, rate floored to 2^-23 cycle a sample; it makes
  SPD 0 0.252 Hz, the port 0.250 Hz, the law). The duck runs 0 .. 2^23 so MIX 127 is exactly wet (the Octatrack's
  run stops one LSB short of 1). SPD/DEP glides are float in knob units, snapped within 1/256 (one LFO-fraction
  step, as the Octatrack). A SLEW offset within 2^-20 sample of its target snaps onto it.
- **The sine is a polynomial** (odd Taylor to z^11 after folding to a quarter cycle, error under 6e-8); the
  Octatrack reads the stock sine table. SLEW's divide is a Newton reciprocal (bit guess + 3 steps).
- **RND seed:** `fx_vibrato_init` and `fx_vibrato_start` both seed 0x5EED01 (the Octatrack's payload A word),
  whatever the state's address. The Octatrack mixes its r7 in. An earlier version mixed the state's address in;
  that made the output depend on where the state sits, so the host and the sound chip gave different bits in
  `sdk/tests/test_effects.py` (the "full" scenario, SHP at RND). Consequence: tracks that start RND on the same
  block with the same SPD draw the same random sequence, as the periodic shapes already start on the same phase.
  If the owner wants per-track sequences, the way that keeps host and chip equal is a file-static counter of
  inits mixed into the seed (one word of L2 data), at the price of a track's sequence depending on how many
  inits came before it.
- **The line is part of the state** (the Octatrack used its slot's own Y buffer).

## Measured against the Octatrack reference (`tests/compare_ot.py`: 102 checks, PASS)

Same 1 kHz sine into both (the Octatrack model at 44.1 kHz with the unit's 16-sample block), RND on the same seed:

- Pitch peaks (23 settings, six a periodic shape and five for RND, up and down: 46 checks): within 0.71 cent
  everywhere; limit 0.5 cent or 2 %. Largest: RND SPD 30 DEP 100 down, -37.27 vs -36.56 (limit 0.73, the closest
  call); at the line's cap (SPD 0, DEP 127) the port is 1 % shallower (SINE 30.60 vs 30.91 cents up) because the
  cap is the same 11.34 ms in both and the Octatrack's SPD 0 runs 0.9 % fast (0.252 Hz, its Q23 rounding).
- Rate: within 0.003 Hz (1 % limit: the Octatrack's own Q23 rounding is 0.9 % at SPD 0).
- WID: R's lead 0.125 / 0.250 / 0.496 cycle at 32 / 64 / 127 in both.
- Level on a sine: -0.012 dB (port model) vs -0.015 dB; limit 0.5 dB.
- Times (ms, Octatrack / port): fade-in at init to 50 % 5.08 / 5.33, to 99 % 15.96 / 16.00; MIX 127->0 to 50 %
  2.18 / 2.00, to 1 % 12.70 / 12.67, exactly 0 at 29.4 / 30.7; MIX 0->127 to 90 % 6.53 / 6.33; SHP switch
  33.0 / 34.3, back to 90 % 42.8 / 44.0; DEP glide 50 % 28.3 / 28.3, 90 % 53.7 / 54.0; SPD glide 50 % 37.0 / 37.3,
  90 % 63.5 / 63.3. Limit 10 % or one block.
- MIX 0 is the input exactly in both.

## The C port against the DT2 model (`tests/test_host.py`, `tests/diag_delay.py`)

18 cases a rate (each shape at defaults and at every main value 127, the line's cap, RND fast with WID, impulses,
silence, a sweep, an automation run with every value jumping and LFO fractions and SHP switches, MIX toggling):
worst SNR 66.7 dB at 48 kHz, 64.0 dB at 44.1 kHz (limit 60), most cases 90-133 dB; silence exactly zero in both.
The differences are float32's: the tap sits up to 7e-4 sample off the model's at a 1,000-sample delay, and
after glides the rate's 2^-32 truncation can land one LSB apart (a 5e-3 sample phase drift over seconds). No
case switched shape on a different block. The justification of the 60 dB line is in `test_host.py`'s docstring.

## Safety (`tests/props.py`: PASS)

- 288 corner settings (4 shapes x SPD 0/64/127 x DEP 0/127 x SLEW 0/127 x WID 0/127 x MIX 0/64/127), a full-scale
  noise burst then silence: output finite, no subnormal, exact zeros from at most 1,107 samples after the input
  stops (measured: 798). With silence in, the line holds zeros, so out = m x 0 + (1 - m) x 0 = 0 exactly.
- Fuzz: 60 runs x 300 calls of random words on all twelve slots (negative, over 2^30, fractions), on 4x
  over-range square and noise, full-scale square, sweep: finite, no subnormal, |out| <= the input's peak (a
  linear-interpolated tap and a convex blend cannot exceed it).
- MIX 0: the output is the input bit for bit from the first sample, every shape at SPD/DEP 127.
- DEP 0, MIX 127: the output is the input exactly 2 samples late (from 33.7 ms, when MIX's run lands on 1).
- SLEW 127's offset after 60 s of DEP 0: exactly 0 (snapped), no subnormal on the way.
- Nothing in the port can make NaN or Inf from finite input: no divide (the reciprocal runs only for SLEW >
  512 x dphi > 0), every table index is clamped, words are clamped, the tap is clamped into 2 .. 1,105.9.
  A NaN or Inf in the input passes to the output and stays in the line for up to 23 ms.
- Subnormal input: the host passes it through the dry path, the SHARC flushes it; the port creates none itself.

### Rounding mode

The tap's floor is `k = (int32_t)d` and `f = d - (float)(k & 2047)`. d stays in 2 .. 1,105.9, so the cast's
truncation (selcc emits `TRUNC`, which rounds toward zero whatever MODE1's TRUNC and RND32 bits are) is the floor,
and d - k is exact; the mask changes nothing (k < 2^11, a `_Static_assert` holds LINE under it) and lets selcc
convert with one `FLOAT` instead of two. The earlier floor, `(d - 0.5 + 1.5 x 2^23) - 1.5 x 2^23` (the Flanger
still uses it), is right only under round to nearest with 32-bit floats; MODE1 at the dispatch is the stock OS's
and was never read on a unit. The review's rounding-mode test (against an asserting copy of the port under the
sanitizers) shows it: over 9,043,970 delays from 2 to 1,106, the cast is wrong 0 times under every mode, the old
floor 2,259,888 times toward zero, down and up (0 at nearest); the port run under each mode (four shapes, every
main value 127, 3,000 calls, words moving in the second half) stays finite, within the input's peak, and every
tap's f in [0, 1]. The same test against the old source aborts in the tap assert (`f=1.436`). The change gives
the same bits as before at round to nearest: `tests/vectors.c`'s host and selsim printouts and the test_host and
props results are identical to the previous run's.

## Behaviour at init

`fx_vibrato_start(state, params)` (or `fx_vibrato_init` + words) clears all 9,012 bytes (lines included), sets
the duck fully down and takes the words. The first block snaps SPD's and DEP's glides, the knots and the taps
onto the knobs (no glide from zero), so the shape starts at once and the wet fades in from dry: 50 % at 5.3 ms,
99 % at 16 ms, exactly MIX's value at 33.7 ms; the line is empty, so the first 2-1,106 samples of wet are the
line filling (under the fade). If SHP is not SINE at init it switches on the first block (the duck is already
down). `fx_vibrato_run` reads slots 0-6 every call; a send pins MIX at 127.

## selsim (11 December 2026)

selcc with `SELCC_NO=simd_edges`, `-proc ADSP-21565` (the harness library's; the 21569 .s is identical), run in
selsim, against the same `tests/vectors.c` built by host gcc: **identical printouts**, 12 cases, 2,120 calls
(135,680 output words, each call's FNV-1a; plus every case's first block word for word): silence; impulses;
a 20 Hz-20 kHz sweep; noise; SINE, TRI, SQR, RND each with every main value 127 and MIX 64 (among the dearest, "Costs");
RND with WID 64 on the sweep; SQR at the line's cap; automation of every slot every call with LFO fractions and
SHP through all four; MIX toggling 0/127; two noise-then-silence tails (exact zeros in their last third, both
builds). Host with and without flush-to-zero: identical. No SIMD in selcc's output (0 PEYEN, 0 S registers). Calls:
selcc emits `CJUMP` as well as `CALL`, so both were listed by target. There are four call sites, all to the
port's own functions: `vb_shape` twice (once a knot, outside the per-sample hardware loop
`LCNTR = 0x10, DO ... UNTIL LCE`), `fx_vibrato_init` (from `fx_vibrato_start`) and `fx_vibrato` (from
`fx_vibrato_run`). No library routine, and 0 `RECIP` or `DIV` instructions: no divide.

## In the repository's build

`"sound": {"sources": ["src/fx_vibrato.c"], "api": "params", "stateBytes": 9012, "entry": "fx_vibrato_run",
"init": "fx_vibrato_start"}`; the knobs in `effect.json` are the record's, unchanged. `scripts/dt2-effects.mjs`
links the three tables into the effects' data range (`fx_data` from 0x20045000) and the code into the code range
from 0x20025000. The 9,012-byte block goes in the L2 pool the bigger effects share (sdk/effects/README.md);
`fx_vibrato_start` clears all of it, so it does not matter which effect used the block before. The morning's
review found that the tables did not link; that was with an old scratch insert LDF that placed no data.

## On a send (owner's decision, behaviour unchanged)

The effect cannot tell a send from a track; on a send the base pins MIX at 127. With MIX at 127 the output is
m wet + (1 - m) dry, and m is held down twice, so the send returns some of its plain input:

- **When VIBRATO is chosen on a send (init):** the wet fades in from dry. Dry share at the end of each call:
  98 % at first, under 50 % from 5.3 ms, under 1 % from 16 ms, exactly 0 from 34 ms (about 5 ms of dry in all).
- **When SHP changes:** the wet ducks to dry, the shape switches when the duck is fully down (34 ms), and the wet
  returns: dry over 10 % for 43 ms, under 50 % from 40 ms, under 1 % from 51 ms, exactly 0 from 69 ms (about 34 ms
  of dry in all).

What a musician hears: the send's return is added to the tracks' own sound, so for those moments the sent part
of the tracks is heard twice in phase, a short level bump (up to +6 dB on what is sent when the send is as loud as
the track; +3.5 dB at a send 6 dB down), with a brief comb or chorus colour while the delayed wet and the dry
cross. It is about 1/200 s when the effect is chosen and about 1/20 s on an SHP change. A track that only feeds
the send (its own level down) instead loses its wobble for those 40 ms: the pitch sits on centre. Steady state
leaks no dry (the review's section 5: 0 of 76 impulses).

The alternative, ducking to silence when MIX is 127 (the dry share follows MIX's own run, not the duck's):

- On a send, the return goes quiet instead: a 40 ms dip around each SHP change, and the line filling (2 to
  1,106 samples of silence) under a fade-in from nothing at init.
- On a track the same rule hits every insert at MIX 127, which is the default: an audible 40 ms dropout on each
  SHP change and a fade-in from silence when the effect is chosen. To keep tracks as they are, the base would
  have to tell the effect it runs on a send (for example a flag in one of the unused words 12-15, or a separate
  init), a change to the dispatcher's contract.
- In the port: the dry gain gets its own run (`g += gstep` in place of `g = 1 - m`, the same work a sample),
  a few instructions a knot (well under 1 % of a call), 8 bytes more state, and the tests and model updated;
  the selsim bit-exactness has to be proved again.

## Costs

Cycles a call (`tests/sim_bench.c`, run by the port's bench script outside the repository): selsim with the repository's pinned selcc/seld/selsim (the
cached build `scripts/dt2-effects.mjs` uses), `-proc ADSP-21569`, `SELCC_NO=simd_edges`, the repository's libsel;
200 calls, by difference of selsim's totals with and without the calls; the bus in L1. Three placements:

- **build**: code in L2 (`seg_l2_swco`, as the source says) and the state in L2 (`seg_l2_bss`), as the
  repository's build links it. This is the figure for the price.
- **L1 code**: the same with the code in L1, a bound for code running from a warm instruction cache.
- **L1 state**: code L2, state L1. The first bench left the state in L1, which the build never does for a
  9 KB block; kept only to show the difference (about 3,400 cycles a call are L2 data waits).

| Settings | build (L2 code, L2 state) | L1 code, L2 state | L2 code, L1 state |
|---|---|---|---|
| Defaults (SINE 80/48/0/0, MIX 127) | 14,725 | 9,437 | 11,221 |
| SINE, every main value 127, MIX 64 | 14,677 | **9,497** | 11,306 |
| TRI, the same | 14,635 | 9,422 | 11,366 |
| SQR, the same | 14,878 | 9,426 | **11,584** |
| RND, the same | 13,705 | 9,239 | 10,372 |
| RND, every word moving every call | 13,612 | 9,159 | 10,284 |
| SHP stepping every 8 calls, words moving | 14,593 | 9,466 | 11,264 |
| SQR, every main value 127, MIX 127 (a send) | **14,931** | 9,409 | 11,512 |
| `fx_vibrato_start` (init) | 5,772 | 4,903 | 5,808 |

The dearest setting depends on the placement (bold): SQR at MIX 127 as built, SINE at 127 with code in L1, SQR at
MIX 64 with the state in L1; the spread is under 10 % (the sample loop has no data-dependent branch). As built,
the dearest is 14,931, 2.24 % of the 666,667-cycle block; sixteen tracks and three sends at that: 283,693, 42.6 %
(L1 code: 180,447, 27.1 %). The earlier figures (11,863 dearest, 33.8 % for 19) were the L1-state placement and
too low by about 29 %; the second review measured 15,295 / 15,173 with the old floor, this bench 15,360 for the old
source at SQR MIX 127: the new floor saves 2.8 %.

The price: the record's provisional 10,470 first / 6,340 each was not from this code and was below every selsim
figure here. The review measured per call (EMUCLK around each `fx_vibrato_run`) a worst of 15,095 cycles with code
in L2 and the cache off and 9,584 with code in L1 (SQR at 127 with MIX 64, within 1 % of the bench's dearest). On
11 December 2026 the record's provisional price was raised to those: first 15,095, each 9,584. The state's L2 waits
are data accesses an instruction cache does not remove, so the L1-code figure is selsim's own estimate of a
warm-cache run. A unit measurement (the effects README's step 5, at SQR with every main value 127 and MIX 127, and
SINE at 127) is still owed before `provisional` goes.

The loop could be cheaper: selcc keeps the write position and the slopes on the stack (`DM (-0x18,I6)` loaded
and stored every sample). That is the compiler's register allocation; not changed.

Memory: state 9,012 bytes a track (two 1,112-float lines, 116 bytes of the rest); for 16 tracks and 3 sends
171,228 bytes (171,304 at the build's 8-byte stride). Code (scratch link, ADSP-21569): `fx_code` about 5 KB,
selcc's `.sel_place` record about 1 KB (never loaded), three const tables 396 bytes (`seg_auto_data`, placed by the
repository's LDF in the effects' data range). Stack: fx_vibrato's frame 46 words
(184 bytes); the whole vectors program peaked at 996 bytes in selsim.

## Not done, not verified

- Not run on a unit; no listening. The price stays provisional (above).
- MODE1 at the dispatch on a unit is not known; the port no longer depends on its rounding bits for the tap (the
  Flanger's floor still does).
- The module's Octatrack files were read, not changed.
