# FET76 for the Digitakt II sound chip (C port)

A C port of the Octatrack module `sdk/octatrack/modules/fet76` (0.1.0-experimental; MaMarko, written with Claude in
octabam; octabam MIT, Copyright (c) 2026 Sam Banks) for the Digitakt II's ADSP-21569 (32-bit float, 48 kHz, 32-frame
stereo blocks). The module's `fet76_ref.py` (class `FET76`, the float model, method "dsp") is the definition; the
port's own model `tests/fet76_dt2.py` imports its constants and knob laws from there (or from `$FET76_REF`). The same
MIT licence; `LICENSE` is the Octatrack module's, unchanged. Ported and reviewed on 11 December 2026.

## Files

| File | What it is |
|---|---|
| `src/fx_fet76.h`, `src/fx_fet76.c` | The port: `fx_fet76_init(state, params)`, `fx_fet76(bus, state, params)` |
| `src/fx_fet76_consts.h` | Generated tables and constants (48 kHz, and 44.1 kHz for the conformance build) |
| `tests/fet76_dt2.py` | The DT2 reference model (float64, any rate, the parameter row decoded as the C does) |
| `tests/gen_consts.py` | Writes the constants header from the model |
| `tests/build_host.sh`, `tests/host_run.c`, `tests/ftlib.py` | Checks the constants and builds `build/ft48.so` (48 kHz/32) and `build/ft44.so` (44.1 kHz/16); the ctypes driver |
| `tests/test_host.py` | C (host gcc) against the DT2 model, both builds |
| `tests/compare_ot.py` | The DT2 port against the Octatrack module's models (sample for sample at 44.1 kHz; behaviour at 48 kHz) |
| `tests/props48.py` | Tails, NaN/infinity/subnormal, MIX, bad input; run with IEEE subnormals on (`SKIP_TAILS=1` skips the long tails) |
| `tests/gen_vectors.py`, `tests/sim_vectors.c`, `tests/cmp_sim.py` | selsim build against the host build, bit for bit |
| `tests/sim_bench.c` | Cycles under selsim -profile |

From this folder:

```sh
tests/build_host.sh
cd tests
python3 -B test_host.py ../build/ft48.so ../build/ft44.so
python3 -B compare_ot.py ../build/ft44.so
python3 -B props48.py ../build/ft48.so
```

`sdk/tests/test_effects.py` runs the effect on the host and under selsim through the dispatcher's calls, bit for bit.

## Calls

As `Dt2InsertEffect` in `src/engine/elektron/dt2-sharc.ts` calls a C effect: `fx_fet76(bus, state, params)` with
`bus` 32 left then 32 right floats, `state` the track's 16-byte block, `params` the track's row of 16 words;
`fx_fet76_init(state, params)` when the track's effect becomes FET76 (it clears the state; the values are read every
block, so it does not read `params`). A null `params` reads as the record's initials. The five earlier ports use
`fx_X_set(s, index, value)` instead; this one reads the row itself, so no glue sits between the dispatcher and it.

## Values (the record `effect.json`, unchanged)

A word is the knob's value << 8; an LFO's fraction (low 8 bits) moves a PLAIN or BIPOLAR value linearly between its
two neighbouring knob values (on the table's value, as the Octatrack's `tab()` interpolates); STEPPED values use the
value only. Words are clamped to 0 .. 127 << 8.

| Slot | Page | Label | Kind | Initial | Range and meaning |
|---|---|---|---|---|---|
| 0 | main | INPT | BIPOLAR | 64 | Gain into the fixed threshold, (v - 64) x 30 / 63.5 dB: 0 = -30.2 dB, 64 = 0 dB, 127 = +29.8 dB |
| 1 | main | OUTP | BIPOLAR | 64 | Output gain after the limiter, the same law |
| 2 | main | ATK | PLAIN | 100 | 0 = OFF (no charging; the gain cell stays in and lets go). 1..127: the attack time constant 800 us x (1/40)^((v-1)/126), 800 us .. 20 us, x3 with ALL; ka = 1 - exp(-1 / (48000 tau)) |
| 3 | main | REL | PLAIN | 64 | Release after held limiting, tau = 1.1 s x (0.05/1.1)^(v/127), 1.1 s .. 50 ms; through the two coupled capacitors (C27 0.022 uF, C22 0.22 uF, Rx 220k), so short peaks let go faster |
| 4 | main | RATI | STEPPED | 77 | Zones of v x 5 / 128: 0-25 4:1, 26-51 8:1, 52-76 12:1, 77-102 20:1, 103-127 ALL. Thresholds at INPT 0 dB: -20, -17, -15, -13 dBFS peak; ALL sums the four buttons (lower threshold, ratio as 16:1, slower attack, x8 residue) |
| 5 | main | MIX | PLAIN | 127 | Wet share (v + f/256) / 127: 127 the limiter alone, 0 the dry track exactly. A send's MIX is pinned at 127 by the base |
| 6 | setup | REV | STEPPED | 0 | Zones of v x 2 / 128: 0-63 LN (residue eps 0.06), 64-127 BLUE (0.35); ALL x8, capped at 0.5 |
| 7-15 | | | | | Ignored |

## What differs from the Octatrack module, and why

- **48 kHz.** Every time constant is the model's in seconds (attack, release, Rx coupling, the residue's 8 Hz DC block)
  and recomputed at 48 kHz (`gen_consts.py`). Measured against the Octatrack model at 44.1 kHz (`compare_ot.py`):
  static curves within 0.008 dB for every ratio from -40 to +6 dBFS, release times within 0.1 % (e.g. 661.7 / 661.7 ms,
  3277.8 / 3277.7 ms at REL 0), held gain reduction within 0.01 dB, the residue's 2nd harmonic within 0.01 dB and the
  3rd within 0.06 dB. Attack times to 90 % are 2-20 samples long, so they agree to within one 44.1 kHz sample
  (e.g. 68.0 / 62.5 us; 453.5 / 458.3 us at ATK 1), which is the discretisation of a one-pole, not a change.
- **Float, not 24-bit fixed point.** The port follows the module's float model (`FET76`), not its fixed-point
  arithmetic (`fixed()`, what `fet76.asm` computes): the two differ by up to 1.6e-3 (INPT 64) and 1.9e-3 (INPT 100) of
  full scale on the same 24-bit input (printed by `compare_ot.py`, not a gate), from the DSP's 24-bit rounding, its
  u/8 and G/2 scalings, its table interpolation and its use of the previous sample's G in the charge test.
- **Headroom.** The Octatrack divides the gained input by 32 and limits it there (30 dB of headroom); here the gained
  input is limited at +-32, the same point. The class-A ceiling (|y| at most 0.98, full scale 1.0) is kept.
- **MIX** is the float model's MIX / 127 (the fixed point uses MIX / 128 with 127 as 1.0), written
  y mix + x (1 - mix) so that 127 is exactly the limiter and 0 exactly the input.
- **The row.** Values are decoded once a block from the row, with no glide, as the Octatrack decodes them once a
  16-sample block; so a knob turned by hand steps INPT/OUTP by up to 0.47 dB a block, as on the Octatrack. RATI and REV
  are the record's zones (the Octatrack reads 0..4 and 0..1 directly). ATK 0 with an LFO's fraction is still OFF, as
  the Octatrack tests the integer part.
- **Divides.** The model's two quotients (G = 1 / (1 + uA) and lam = w / (1 + w)) are reciprocals by three Newton
  steps from a bit-pattern seed (for x >= 1, within 1e-7 before rounding); the charge test is multiplied through by
  1 + uA. A host build with true divides gives the same differences against the model, so the approximation is below
  float32's own rounding here.
- **Branch-free.** The charge test is a select: every sample computes the charge, so the cost does not depend on the
  signal or the settings (default 11,539, dearest 11,551 cycles a call).

## Denormal, NaN and silence safety

- Once a block each state below 2^-50 is set to zero, so nothing decays into the subnormals and silence ends in
  exact silence. The output under silence is -mean x G x OUTP, which is exactly 0.0 once the 8 Hz mean is (about
  0.7 s); C27 and C22 take longer (tens of seconds at REL 0) but are not heard under silence.
- Every state is range-checked once a block (0 <= uA, uB <= 8; |mean| < 64), written so a NaN fails the test, and
  reset when out of range. The gained input is limited at +-32, the rail keeps uA at most 6, so finite input cannot
  overflow anything.
- A NaN or infinity on the bus: the state is back in range by the end of that block and the next block is finite.
  Within the block it differs: an infinity spoils one output sample on both. A NaN spoils one sample on the host
  (fminf/fmaxf turn it into +-32), but under selsim it spoils the rest of that channel's block (a NaN at sample 5:
  samples 5-31, 27 non-finite outputs). A NaN only arrives from another effect's fault.
- Results (11 December 2026: one run with the tails, then one with `SKIP_TAILS=1` after fixing a bug in the test
  script's later part), host build with IEEE subnormals ON: 1,440 settings, drum loop then silence,
  output exactly 0.0 at most 569 ms after the input stopped, no NaN, infinity or subnormal; three settings (REL 0, ALL,
  BLUE) have the whole state exactly zero after 60 s; 5,608 runs of 9,600 frames (2,004 rows including random and
  out-of-range words on two signals, 204 on eight others: square and DC at 1x and 4x, noise at 1x, 4x, 1e-30, 1e-20,
  impulse, sweep): no NaN, infinity or subnormal anywhere; MIX 0 is the input bit for bit; MIX 127 peaks at 0.980000;
  NaN, +inf and -inf on the bus each give one bad output sample on the host (the one carrying it) and finite output
  from the next block on.

## Behaviour at init

`fx_fet76_init` clears C27, C22 and both means: the gain cell starts at G = 1 (no reduction), as the Octatrack's
init clears its state. The first block already uses the row's values; there is nothing to glide.

## Costs (selsim, SELCC_NO=simd_edges)

| | Code in L2 (as placed, `seg_l2_swco`; selsim: cache off) | Code in L1 |
|---|---|---|
| `fx_fet76`, defaults | 11,539 cycles a call | 6,479 (6,109 in the profile's own line) |
| `fx_fet76`, dearest (INPT/OUTP/ATK/REL 127, ALL, MIX 64, BLUE) | 11,551 | 6,486 |
| dearest with every word's fraction changing each call | 11,551 | 6,486 |
| `fx_fet76_init` | about 22 (profile) | 21 |

By difference of two builds (100 and 300 calls), less test_main's own cycles, as the fuzzbox bench. No SIMD, no call
and no divide in the generated code; the sample loop is a hardware DO loop. Code 2,148 bytes in L2 plus a 32-byte L1
entry stub; constants 2,192 bytes (four 129-float tables, 516 bytes each, and 128 bytes of small ones); state 16
bytes a track (also 16 for each send channel); no scratch, no buffer; stack 904 bytes for the whole vectors test
program in selsim (the effect's own frame is small; not separately measured).

Sixteen tracks at the dearest setting: 184,816 cycles, 27.7 % of a 666,667-cycle block with the code in L2 and the
cache off in selsim (which runs about 2x a warm unit); 103,776, 15.6 %, with the L1 figures. Not measured on a unit.

The review measured with the repository's pinned selcc and ADSP-21569 (the table above came from the upstream tools'
build): 11,552 cycles a call at the dearest with code in L2 (cache off), 6,117 with code in L1 (6,110 at the
defaults); the 6,486 above includes the bench's own overhead. The record's provisional price was raised on
11 December 2026 from the hand-kept 10,519 to 11,552 for `first`; `each` (6,690) already covers the L1 figure.

## Not done, not verified

- Not run on a unit; no listening. The price stays provisional until a unit measures it at the dearest settings.
