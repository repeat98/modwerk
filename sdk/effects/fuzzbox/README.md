# Fuzzbox for the Digitakt II sound chip (C port)

A C port of the Octatrack module `sdk/octatrack/modules/fuzzbox` (0.2.0, by jrs1717, MIT) for the Digitakt II's
ADSP-21569 (32-bit float, 48 kHz, 32-sample blocks). The module's `reference.py` is the specification. Same
licence as the original (MIT, jrs1717); see that module's LICENSE.

## Files

| File | What it is |
|---|---|
| `src/fx_fuzzbox.h`, `src/fx_fuzzbox.c` | The port: `fx_fuzzbox_init`, `fx_fuzzbox_set`, `fx_fuzzbox` |
| `src/fx_fuzzbox_consts.h` | Generated constants (44.1 kHz test build and 48 kHz) |
| `tests/gen_consts.py` | Writes the constants from `reference.py`'s formulas |
| `tests/host_run.c`, `tests/fzlib.py` | Host driver (ctypes) and test signals |
| `tests/compare_ref.py` | Port at 44.1 kHz / 16-sample calls against `reference.py`, same 24-bit inputs |
| `tests/swap_timing.py` | When a MODE change swaps the constants, port against `reference.py` |
| `tests/props48.py` | 48 kHz build: tails end in exact silence, no NaN/Inf/subnormal, no DC drift, bounded, character against 44.1 kHz |

The selsim-against-host check of every effect in this folder is `sdk/tests/test_effects.py` (see
`sdk/effects/README.md`). The port's own selsim vector and cycle-bench scripts and its result logs, quoted below,
were not brought into the repository.

## Parameter slots (`fx_fuzzbox_set(s, index, value)`, value 0..127)

| Index | DT2 knob | Octatrack | Mapping |
|---|---|---|---|
| 0 | main B | DIST (page 1 A) | d = v/128; gain 512 (C0 + C1 d) at half scale; SUST and CLIP also narrow the band-limit |
| 1 | main C | TONE (page 1 B) | t = v/128; KT = P0 + P1 t + P2 t^2; SUST blend M = t |
| 2 | main D | VOL (page 1 C) | 0.89 (v/128)^4 x the follower's makeup |
| 3 | main F | MIX (page 1 D) | v/128, 127 is exactly 1 |
| 4, 5 | main G, H | (none) | ignored |
| 6 | setup B | MODE (page 2 A, slot 6) | 0-31 SUST, 32-63 VINT, 64-95 CLIP, 96-127 OCTV |
| 7 | setup C | (slot 7, empty) | ignored |
| 8 | setup D | SPUT (page 2 C, slot 8) | T = 0.15 (v/128)^2 x env |
| 9-11 | setup F, G, H | (none) | ignored |

The DT2 knobs are those of a track's FX page and the effect list; on a send page the main values sit on A, B, C and
E, F, G instead (on the chorus send the sixth on D), as `sdk/effects/README.md` says.

Defaults (`fx_fuzzbox_init`): DIST 64, TONE 64, VOL 64, MIX 127, MODE SUST, SPUT 0, as on the Octatrack.

## Differences from the Octatrack engine, on purpose

- **48 kHz.** Every one-pole is recomputed from its frequency in Hz (input high-pass 90/80/350/120 Hz,
  band-limits, SUST's 1.6 kHz high-pass, OCTV's 40 Hz, the 10 Hz DC blocker), and the tone quadratics are refitted
  at 48 kHz (`reference.tone_fit` with FS = 48000). The glide (1/64 a sample) and the follower (1/32 up, 1/2048
  down per 16-sample call) keep their time constants: 1 - (1 - k)^(T48/T44), with T the sample or call period.
- **Float, not 24-bit fixed point.** The engine's limits that are reached are kept (the curve's clamp, VOL x64,
  the band-limit's step, the DC blocker's step and output); a final limit of the output is not, so the dry part
  of MIX passes a float bus's over-range input unchanged (the Octatrack's input cannot exceed full scale).
- **Exact silence.** The engine's 48-bit states truncate to zero; here a state below 2^-50 is set to zero once a
  block, so silence in ends in exact zeros and nothing reaches the subnormals.
- **MODE swap.** The engine's glide rounds down and so reaches zero; a float glide only approaches it, so a VOL run
  within the snap distance (64/2^23) counts as zero. The swap is then 0 or 1 block after the engine's.
- **Scratch.** Two 32-float arrays shared by all instances (file statics): the dispatcher runs tracks one after
  another. Not reentrant.

## Results (10 December 2026)

Conformance, 44.1 kHz / 16-sample build against `reference.py` on the same 24-bit inputs (6 signals x 22
settings, 9,600 samples each; `results/compare_ref.log`):

- Silence: exact zero in every case.
- Steady settings and knob automation without MODE changes (85 cases): SNR 52.2 to 103 dB, median 82 dB. The
  lowest are SUST and VINT at DIST/VOL 127, where the engine's 24-bit rounding is amplified by up to x234 and x20
  into the curve.
- With MODE changes: 18.9 to 79 dB, all from the swap landing 0 or 1 block later than the engine's (68 of 199 swaps
  on the same block, 131 one block later; `swap_timing.py`), while VOL is below -100 dB.

48 kHz build (`results/props48.json`, all checks pass): every tail ends in exact zeros and zero channel states
within 0.46-0.58 s of the input stopping; no NaN, Inf or subnormal in output or state over 64 extreme settings and
fast automation on full-scale square, 4x over-range square, DC, 1e-30 noise and full-scale noise (a subnormal
input is passed on as such by the host's dry path; the SHARC has no subnormals); DC in leaves < 1e-6 at the
output; level within 0.08-0.14 dB of the 44.1 kHz build, audible harmonics within 0.5 dB.

selsim build against host gcc on 6 cases, 240 blocks, 15,360 output words: bit-identical.

Cost in selsim (`sel_bench.sh`, cycles a 32-sample stereo call, the code in L2 as `seg_l2_swco` places it; selsim
models L2 code with the L1 instruction cache off, as libsel leaves it):

| Mode | L2 (cache off) | L1 |
|---|---|---|
| SUST (worst) | 13,020 | 6,437 |
| VINT | 10,819 | 5,424 |
| CLIP | 10,800 | 5,414 |
| OCTV | 11,517 | 5,768 |

The loops have no branches, so settings and glides do not change the cost (SUST at defaults without glides:
13,068). `fx_fuzzbox_set`: 178 cycles (L2), 31 (L1). Code: 4,948 bytes in L2 plus a 64-byte L1 entry stub;
176 bytes of constants; 256 bytes of shared scratch; state 192 bytes an instance. No SIMD in selcc's output.

16 instances of SUST: 208,320 cycles a block, 31.2 % of 666,667 (L2, cache off); 102,992, 15.4 % (L1).
