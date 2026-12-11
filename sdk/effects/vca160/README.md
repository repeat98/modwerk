# VCA160 for the Digitakt II sound chip (C port)

A C port of the Octatrack module `sdk/octatrack/modules/vca160` (0.1.0-experimental) for the Digitakt II's
ADSP-21569 (32-bit float, 48 kHz, 32-frame stereo blocks). VCA160 is MaMarko's (Marko Brajković, braikomarko-hub;
first dB666 in his own images), from octabam `modules/vca160` at `ad1523f2`, MIT licence © 2026 Sam Banks
(`LICENSE`, copied unchanged from the Octatrack module). The specification is that module's float model
(`vca160_ref.py`, class `VCA160`); this port is under the same licence. Ported and reviewed on 11 December 2026.

## Files

| Path | What it is |
|---|---|
| `src/fx_vca160.h`, `src/fx_vca160.c` | The port: `fx_vca160_init(state, params)`, `fx_vca160(bus, state, params)`, `fx_vca160_set(state, index, value)` |
| `src/fx_vca160_consts.h` | Generated constants (`tests/gen_consts.py`) |
| `tests/vca160_dt2.py` | The DT2 port's reference model: float64, exact log10/pow, 48 kHz, 32-frame blocks, 16-word rows |
| `tests/gen_consts.py` | Writes the constants and fits the log2 / 2^x polynomials |
| `tests/build_host.sh`, `tests/host_lib.c`, `tests/vclib.py` | Host builds into `build/` (gcc, 48 kHz, 44.1 kHz, UBSan) and their ctypes driver |
| `tests/test_host.py` | Host C against the DT2 model; safety properties |
| `tests/compare_ot.py` | DT2 against the Octatrack's `VCA160` (float) and `fixed()` (vca160.asm bit for bit) |
| `tests/sim_vectors.c`, `tests/cmp_sim.py` | The same C under selcc/selsim and host gcc, compared word by word |
| `tests/sim_bench.c` | selsim cycle bench (by difference of two builds) |

From this folder:

```sh
tests/build_host.sh
cd tests
python3 -B gen_consts.py | cmp - ../src/fx_vca160_consts.h
python3 -B test_host.py
python3 -B compare_ot.py ../../../..        # the repository's root
```

`sdk/tests/test_effects.py` runs the effect on the host and under selsim through the dispatcher's calls, bit for bit.

## Calls and values

As the base's dispatcher calls a C effect (`dt2-sharc.ts`, `Dt2InsertEffect`): `fx_vca160_init(state, params)`
when a track's effect becomes VCA160, then `fx_vca160(bus, state, params)` each block, `bus` 32 left then 32
right floats in place, `params` the track's 16 words (value << 8, fraction bits under an LFO). With `params` 0 the
values come from `fx_vca160_set` (0..127 at a slot, as the other five ports take them). A word outside
0..32767 counts as its nearest end. The slots are `fx-fixture.c`'s `dt2_fx_vca160` record:

| Slot | Record | Range / kind | What the number means | Default |
|---|---|---|---|---|
| 0 | main B, Threshold `THRS` | 0-127 plain | −50 dBFS RMS at 0 to 0 dBFS at 127, linear in dB (0.394 dB a step) | 96 = −12.2 dB |
| 1 | main C, Ratio `RATI` | 0-127 plain | k = 0.992 v/100 up to 100 (1:1 … 2:1 at 50, 3.9:1 at 75, 125:1 at 100, which the module calls 120:1), then k = 1 + (v−100)/27 to 2 at 127 (−1:1: louder in comes out quieter); ratio = 1/(1−k) | 50 = 2:1 |
| 2 | main D, Output Gain `OUT` | 0-127 bipolar | (v−64) × 20 dB / 63.5: −20.2 dB at 0, 0 at 64, +19.8 dB at 127 | 64 = 0 dB |
| 3 | main F | — | unused: the Octatrack's KEY needs its key bus; the Digitakt II has none (the record leaves it empty) | |
| 4 | main G, Mix `MIX` | 0-127 plain | v/128 of the compressed signal, 127 exactly the compressor alone, 0 exactly the track | 127 |
| 5 | main H | — | unused | |
| 6 | setup B, Knee `KNEE` | STEPPED HARD/OVER | value × 2 / 128: 0-63 HARD (starts at the threshold), 64-127 OVER (10 dB soft knee) | 0 = HARD |
| 7-11 | setup C, D, F, G, H | — | unused | |

The DT2 knobs are those of a track's FX page and the effect list; on a send page the main values sit on A, B, C and
E, F, G instead (on the chorus send the sixth on D), as `sdk/effects/README.md` says.

The law, a sample (`fx_vca160.c` top comment): ms = (L²+R²)/2; S += α(ms − S) with τ = 34.7 ms (α = 1 − e^(−1/(fs τ)));
over = 10 log10(max(S, 2^−23)) − T; HARD: oe = max(over, 0); OVER: oe = over past 5 dB, else d²/20 with
d = clamp(over + 5, 0, 10); g = clamp(−k oe + OUT, −96, +24) dB; out = x (MIX g + 1 − MIX), one g for both channels.
In the code levels are in bits (3.01 dB of mean square, 6.02 dB of gain), HARD is OVER with a zero-width knee so
one branch-free loop serves both, log2 and 2^x are polynomials on the float's bits (errors 1.6e-5 bits and 3.4e-6,
pinned to be exact and continuous at every power of two), the exponent's int-to-float is a bit trick. No divide,
no library call, no table, no inline asm; a hardware loop (`LCNTR = 0x20, DO … UNTIL LCE`), no SIMD.

## What differs from the Octatrack module, and why

- **48 kHz.** α is recomputed from τ in seconds; attack and release measure the same in milliseconds and dB/s
  (below).
- **Float, not 24-bit fixed point.** The gain law is computed directly (the Octatrack's 33-entry log and exp tables
  are not carried over); the Octatrack's full-scale limits on the input words and the output are not reproduced:
  the DT2 bus is float. So OUT +19.8 dB at RATI 0 makes a full-scale input 10× (+20 dBFS) on the bus where the
  Octatrack clipped at 0 dBFS. **Owner decision:** add a clip at ±1 (or higher) if the bus should never carry that.
- **No KEY.** Slot 3 is ignored; the detector always hears the track (or the send) itself.
- **Values move in a line over the block** from the last block's to this one's (the Octatrack steps them every 16
  frames); the first block after init starts on them. KNEE switches at a block's start, as on the Octatrack.
  Fraction bits count for every value (the Octatrack's MIX read only the integer part). **Owner decision:** the
  line costs about 5 adds a sample; plain steps would match the Octatrack more literally.
- **KNEE is a 0-127 STEPPED value** (two zones, `fx.h`), where the Octatrack's word held the index.
- **Safety additions** (no audible effect): the mean square is capped at 2^20 (+60 dBFS); an inf or NaN input
  sample reads as the cap (a compare with NaN is false), so the state stays finite; a mean square below 2^−60 counts
  as 0, and a state below 2^−60 is set to 0 at a block's end. The Octatrack's fixed code floors its state at 2^−23;
  the float model and this port floor only the level they take the log of, so gains are the same.

## Safety: tested on the host build with UBSan (`tests/test_host.py`, all pass)

- Silence in gives exact zeros out at once (x × gain), and the state is exactly 0 1.40 s after full-scale noise
  stops (at the dearest settings too). The state never holds a subnormal; the output holds none for inputs down to
  1e-30 (outputs below 1.2e-38 would be subnormal on the host; the SHARC flushes them, see selsim below).
- No NaN or inf in output or state over 128 extreme settings (THRS 0/127, RATI 0/100/101/127, OUT 0/127,
  MIX 0/1/64/127, KNEE both) × 2 automations (steady, random every block) × 7 signals (full-scale square, 1e4 noise,
  3e38 noise, DC, 1e-30 noise, 1e-20 noise, sweep). At 3e38 × OUT +20 dB the output overflows to inf as any gain
  would; the state stays finite. A NaN or inf input sample: state finite (peaks at 1.24e3), output finite from the
  next block; the detector then ducks for a few hundred ms, as for a very loud hit.
- MIX 0 is the input bit for bit at any setting; below the threshold at OUT 0 dB, HARD, the input bit for bit.
- Garbage words (negative, 2^31−1, −2^31, 70,000) act as their nearest end.
- `fx_vca160_set` (params 0) and the row interface give the same bits after block 0.

## Init

`fx_vca160_init` sets every field (the tests run it on 0xa5 garbage), the detector to 0 and the values to the
given row with no line; with params 0, the defaults. Starting from S = 0 the first hit's attack runs from silence,
as in both Octatrack models (34.7 ms τ: 2.8 ms to 63 % for a step 30 dB over). On a send the base pins MIX at 127.

## Results

Host C (48 kHz) against the DT2 model, 70 runs (7 signals × 10 settings incl. random automation with fraction
bits and LFOs on four values): worst gain error **2.0e-4 dB** (bound 0.01); zero inputs give exact zeros in both.

Against the Octatrack (`tests/compare_ot.py`, all pass):
- C built at 44.1 kHz against `VCA160` (44.1 kHz, float64) sample by sample, 24 runs: worst **1.4e-4 dB**.
- Steady law, 1 kHz tone −50…0 dB RMS, 8 settings (ratios 2:1 to −1:1, both knees, OUT, MIX 64): DT2 48 kHz model
  against `VCA160` 44.1 kHz **0.000 dB** worst; against `fixed()` **0.001 dB** worst wherever the Octatrack's
  24-bit input does not clip (tones peaking at or above full scale, −3 and 0 dB RMS, clip there and are left out).
  The strongest partial out is the input's 1 kHz in every case (no pitch change).
- Time (RATI 100, threshold −29.9 dB, DC steps): attack to 63 % 18.98 / 6.94 / 2.80 ms for 10 / 20 / 30 dB over;
  release 119.9 / 122.5 / 123.4 dB/s — identical to two decimals in DT2 48 kHz, `VCA160` and `fixed()` 44.1 kHz.

selsim (11 December 2026): the same C through selcc with `SELCC_NO=simd_edges` and through host gcc
(`-ffp-contract=off`), 16 cases, 3,330 blocks: silence, two impulses (defaults, dearest), two sine sweeps 20 Hz–
20 kHz (HARD, OVER), noise (defaults, dearest, KNEE 64 and 63: both zone edges), drums with random values and
fractions every 3 blocks, tone steps under four LFOs with KNEE flipping, full-scale square at the dearest, 1e4 then
1e-30 noise, garbage words, NaN/inf samples, 20 blocks of loud noise and 2,180 of silence. **BIT-EXACT**: the
first four blocks of every case word by word (and the NaN blocks), every later block by an FNV-1a hash of its 64
words plus the detector state, and the full state at each case's end: 6,608 printed words, 0 differing; 2 words
differ only in a NaN's payload (both NaN). Hashes count a subnormal as 0 (the SHARC has none). The detector state
after a NaN input is the same finite value on both; the long silence ends with the state exactly 0 on both.
`sizeof(struct fx_vca160)` 60 on both.

## Costs (selsim; cycles a call by difference of 100- and 300-call builds)

| | L2 code (seg_l2_swco; selsim: cache off) | L1 code |
|---|---|---|
| `fx_vca160`, defaults | 9,665 | 4,732 |
| dearest (THRS 0, RATI 127, OUT 127, MIX 127, OVER) | 9,665 | 4,732 |
| values changing every block (lines active), defaults or dearest | 9,665 | 4,732 |
| `fx_vca160_init` | 357 | 340 |

No branch in the loop depends on a value, so every setting costs the same. Sixteen instances: 154,640 cycles a
block, 23.2 % of 666,667 (L2, cache off); 75,712, 11.4 % (L1). The verification record puts selsim's L2 figures at
about twice a warm unit's, so roughly 4,800-5,000 a call on a unit: **an estimate, not measured.**

The review measured the port with the repository's pinned selcc and ADSP-21569: 9,285 cycles a call at the dearest
with code in L2 (cache off), 4,526 with code in L1 (the table above came from the upstream tools' ADSP-21565 build).
The record's provisional price, 9,292 first / 5,734 each, was carried over from the development base and is not from
this port; it covers both figures, so it stays as it is until a unit measures it.

Memory: code 2,198 bytes in L2 plus a 64-byte L1 entry stub; no data or bss section; state 60 bytes a track (plain
data, no pointers); stack: `fx_vca160` frame 55 words plus `fx_vca160_values` 7 words (about 250 bytes, within the
dispatcher's 2,048-byte C stack). selcc also emits a 436-byte `.sel_place` placement note (text, not code).

## Not done, not verified

- Not run on a unit; no PCM take, no listening. The Octatrack module itself has not been listened to either (its
  README).
- No unit has run an `"api": "params"` effect yet (VCA160 and the other ports of 11 December use it); the build and
  `test_effects.py` handle it.
- The unit cost is estimated from selsim, not measured; the instruction-cache behaviour with other effects in a kit
  is not known.
- Bit-exactness past each case's fourth block rests on a 32-bit hash a block, not word-by-word printing (selsim's
  console costs about 74,000 cycles a character).
- Two owner decisions are open (above): a clip at the output, and the value lines against plain steps.
