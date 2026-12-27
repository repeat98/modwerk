# AIR CHORUS (AIRC) on the Digitakt II

A port of Chris Johnson's Airwindows Chorus (MIT, copyright (c) 2018 Chris Johnson), the same code the Octatrack
module `airwindows-chorus` runs, to C for the Digitakt II sound chip. Send-only, one instance. Ported and reviewed
on 11 December 2026; nothing was run on a unit.

## Files

| Path | What |
|---|---|
| `src/fx_airwindows_chorus.{c,h}` | the port |
| `LICENSE` | MIT: Chris Johnson's notice, the Octatrack and Digitakt II port lines |
| `tests/dt2_model.py` | float64 reference model at 48 kHz (the definition the C code is tested against) |
| `tests/host_run.c`, `tests/aclib.py`, `tests/build_host.sh` | host gcc build (`-O2 -ffp-contract=off`, into `build/`), ctypes API |
| `tests/compare_model.py` | C (host) vs model, 5 signals x 12 settings |
| `tests/compare_ot.py` | model (48 kHz) vs the Octatrack module's `reference.py` (44.1 kHz) |
| `tests/props48.py` | NaN/Inf/subnormal, automation, exact silence, tail, level bound |
| `tests/gain.c`, `tests/fresp.c` | level bound on long runs and steady tones up to Nyquist (from the review) |
| `tests/ring_lengths.sh` | the ring length is the least that gives the 16,384 ring's bits |
| `tests/sanitize.sh` | ASan/UBSan host runs of sim_test.c and of both vector sets through the entries |
| `tests/sim_test.c` | selsim vs host, port API, hash for hash (its host half in `build/sim_test_host`) |
| `tests/review_vectors.c`, `tests/one.py` | the reviewer's vectors through the dispatcher's entries, host vs selsim (repo selcc) |
| `tests/entry_bench.c`, `tests/prof.py` | cycles of the entries under selsim, repo selcc, state in L2 (`python3 tests/prof.py <repo> airwindows-chorus <bench.c>`) |

## The dispatcher's entries

`effect.json` `"sound": { "sources": ["src/fx_airwindows_chorus.c"], "api": "params", "stateBytes": 71524,
"entry": "fx_airwindows_chorus_run", "init": "fx_airwindows_chorus_start" }`. No build glue: `_start(s, params)` is
the port's init (84 bytes, rings left to the cold start) plus three sets; `_run(bus, s, params)` hands a changed
value of slots 0, 1 or 5 to `_set` (its own table `seen[3]` in the state) and runs the block. The port API
(`_init`, `_set`, `fx_airwindows_chorus`) stays for the tests.

From this folder:

```sh
tests/build_host.sh
python3 -B tests/compare_model.py build/ac48.so tests
python3 -B tests/compare_ot.py ../../octatrack/modules/airwindows-chorus tests
python3 -B tests/props48.py build/ac48.so
build/gain && build/fresp && tests/ring_lengths.sh
REPO=../../.. tests/sanitize.sh
```

`compare_ot.py` prints the comparison and does not fail: the two cases over 0.5 dB (below) are reported, not
gated. `sdk/tests/test_effects.py` runs the effect on the host and under selsim through the dispatcher's calls, bit
for bit.

## Parameter mapping

The knobs are a send page's: A, B, C over E, F, G, the sixth value on D on the chorus send.

| Slot | Knob | Name | Default | Meaning (k = v/128, 127 -> 1) | OT |
|---|---|---|---|---|---|
| 0 | A | SPD | 64 | LFO k^4 x 7.0187 Hz | same Hz |
| 1 | B | RNG | 64 | centre delay k^4 x 92.513 ms (4440.62 samples) | same ms |
| 5 | G (D on the chorus send) | DEP | 127 | the sweep's depth and the air's amount: 0 a plain delay of RNG, 127 the original at full wet | MIX, which also sets dry/wet |
| 2-4, 6-11 | - | unused | - | ignored | - |

The output is the wet part alone: the send's level is the dry/wet balance. On the Octatrack the same knob is MIX,
upstream's wet, which sets the depth, the air and dry/wet at once. The base pins a value labelled MIX at 127 on a send
and hides it, which left this effect at a fixed full depth; as DEP it is the depth alone, and its default 127 sounds
as the send did with MIX pinned.

No STEPPED values. Out-of-range values are clamped to 0..127; the fraction bits of the params row are dropped
(value >> 8). Glides as the OT engine: SPD one pole, RNG and DEP two in cascade, pole 1/1024 at 44.1 kHz moved to
48 kHz; the first block after init starts each glide on its target.

## Differences from the Octatrack module, and why

- 48 kHz by meaning: LFO in Hz, delay in ms, glides in ms. The air stage (1/256, 1/1.0001) and the read's /50
  correction stay per sample, as upstream keeps them at every rate.
- Float, not fixed point; the phase is a 32-bit word with the increment rounded to the nearest count.
- **Ring input limited to +-1.0** (`FX_AIRWINDOWS_CHORUS_FULL_SCALE`), as the Octatrack's store into its ring
  saturates (and as the DT2 Flanger port does). Without it the air stage's resonance builds up to 49x (+33.8 dB) on a
  steady full-scale Nyquist tone. With it the wet part is at most 1.02 x full scale. The air stage lifts highs into
  the ring (steady sine, DEP 127): 1.25x at 10 kHz, 1.77x at 15 kHz, 3.7x at 20 kHz, 291x at 24 kHz, so the limit
  acts on a 10 kHz sine above -1.9 dBFS, 15 kHz above -4.9 dBFS, 20 kHz above -11.5 dBFS.
- Ring 8,928 (+2 mirror words) a channel, written descending as upstream; 71,524 bytes of state. 8,915 is the least
  that works: a read reaches 8,883 samples back and a block's 32 writes precede its reads. `ring_lengths.sh` shows
  8,928 gives the 16,384 ring's bits and 8,914 does not. 8,928 is a multiple of 32: with 8,916, 8,918 or 9,214 the
  selsim gliding bench (cache off, L2) cost ~1,850 cycles more a block than with 8,928/8,944/8,960/16,384; cause not
  found. The read position wraps with two conditional adds (no branch).
- Cold start: init zeroes only the 84 bytes before the rings; the rings are cleared 524 positions a channel a block
  over the first 16 blocks (10.7 ms), during which the read is at offset 0 and the output silent. `_Static_assert`s
  tie COLD, COLD_SLICE, LINE and the reach together.
- Snaps: glide distances snap to 0 below 2^-8 counts (SPD), 2^-16 samples (RNG), 2^-24 (DEP); air states flush below
  2^-24 after each block (a depth of exactly 0 or 1, exact silence).
- Scratch: 4 x 32 words (512 bytes) static, shared by both channels; not reentrant (one instance).

## DEP instead of MIX (11 December 2026)

Slot 5 became DEP (above): the output is the wet part alone, and the model, the host driver and the tests follow it.
`compare_ot.py` mixes the DT2 output with the dry as the Octatrack's MIX does before it compares, and its figures are
unchanged (delay within 0.017 ms, level within 0.152 dB up to 5 kHz and on the chord, the same two cases over
0.5 dB). C against the model: `cases 60; nonfinite outputs 0; failing 0`, `silence: exact zero in 12 of 12`, worst SNR
53.0 dB; MIX 0 and every 0 are no longer bit-identical cases (no dry passes), so only silence is required to be.
`props48.py` now bounds |out| by 1.0205 whatever the input (it was max(1.0205, largest |in|) while the dry passed):
`0 of 6000 runs`; exact silence in all 81 tail runs, latest after 3.97 s. `gain` (nine settings, two of them at DEP 0
and 64) and `fresp`: `PASS: 0 over 1.0205`. `ring_lengths.sh` and `sanitize.sh` pass; `test_effects.py` and the
reviewer's vectors give the same bits on the host and under selsim. Through the entries (`entry_bench.c`, 40 blocks,
the first 16 cold), the blocks average 17,372 cycles (18,117 with MIX) and 17,584 with RNG flipping (18,338).

## Checks (11 December 2026, with MIX)

All 16 steps passed.

- Ring length (`ring_lengths.sh`): `ring 8928: the same bits as 16384 (1143 lines)`, `ring 8914: differs from 16384
  in 46 lines, as it must`, `the source refuses 8914 (static assertion)`.
- C vs model: `cases 60; nonfinite outputs 0; failing 0`, `silence: exact zero in 12 of 12`; worst SNR 53.0 dB, max
  error 3.4e-3 (noise, RNG stepping 0/127). Tolerance: SNR >= 50 dB and max error <= 5e-3 of max(peak, full scale)
  (was "of peak": the limit lowers the noise peaks to ~0.6 while the read-position error scales with the ring, which
  is limited to full scale). Edge samples: `291280 of 2304000 (12.6 %)`; 215,952 of them lie in cases that are
  bit-identical anyway (RNG 0 or MIX 0: every offset is a whole sample), 75,328 (4.9 %) in the 40 others. They are
  bounded, not ignored: error <= 0.08 x full scale + 5e-3 (the upstream read's own jump, two second differences / 100),
  largest seen 0.080.
- Model vs OT `reference.py`, tones at -12 dBFS (below the ring limit; reference.py does not model the OT's
  saturation): delay within 0.017 ms; vibrato within 0.05 cents and 0.0006 Hz; glides within 0.6 ms; level within
  0.152 dB up to 5 kHz and on the chord. Over 0.5 dB, two cases, both frozen LFO (0/127/127): +0.670 dB at 10 kHz
  and +1.706 dB at 15 kHz (a frozen read sits at a different fraction at each rate, 8159.65 vs 8881.25 samples, and
  the three-point read's treble depends on the fraction). Moving settings: +0.14..+0.46 dB at 10-15 kHz.
- Safety (`props48.py`): 6000 runs: `nonfinite 0, subnormal outputs 0, state not clean 0`, `|out| over max(1.0205,
  largest |in|): 0 of 6000 runs`; automation `bad blocks 0`; exact silence in all 81 runs, latest after 3.97 s.
- Level bound, long runs: `gain` (600 blocks, 7 settings, DC/Nyquist/step) and `fresp` (steady tones 1-24 kHz, 4000
  blocks): `PASS: 0 over 1.0205`; Nyquist full scale now 0.040 out (was 49.1).
- Sanitizers (ASan+UBSan): sim_test exit 0 and equal to the plain build; insert_vectors and review_vectors through
  the entries exit 0, every tally nonfinite 0.
- selsim vs host, port API (the upstream Selache build, `SELCC_NO=simd_edges`): `SIMD-mode writes in fx.s:
  0`, `IDENTICAL: every block hash and printed word`, stack 1008 bytes. Calls in fx.s: only the port's own functions.
- selsim vs host through the dispatcher's entries (repo selcc, ADSP-21569): repo `insert_vectors.c` IDENTICAL,
  reviewer's `review_vectors.c` IDENTICAL (NaN-filled state before start: nonfinite 0; two instances interleaved:
  SAME; NaN ring vs zero ring after init: SAME).
- L2 placement: the send-only block of 71,524 bytes follows the L2 pool the bigger insert effects share
  (sdk/effects/README.md); `node scripts/dt2-effects.mjs build` prints where.

## Costs (selsim, cycles; a unit block is 666,667)

Through the entries (repo selcc, `entry_bench.c`, state in L2, port code in L2, cache off, by difference):
start (the dispatcher's init) **2,274** (was 1,050,515 through the glue); a block, dearest **16,761**; RNG flipping
**16,959**.

Port API (the port's bench with the upstream Selache build, -proc ADSP-21565, by difference):

| code / state | cold (first 16) | default | dearest | gliding | set |
|---|---|---|---|---|---|
| L2 / L2 (cache off) | 15,416 | 16,135 | 16,134 | 16,846 | 275 |
| L1 / L1 | 4,739 | 7,621 | 7,621 | 7,802 | 78 |
| L2 / L1 | 13,184 | 14,503 | 14,501 | 15,044 | 208 |

The bench's init figure (4-16 cycles) does not measure init (it cannot be below its three set calls); use the start
figure above. Against the port before the review (15,710 / 7,287 / 14,025 default) the block costs 2-5 % more: the
ring's wrap compares and the limit. Code in `seg_l2_swco`; scratch 640 bytes (512 since DEP); state 71,524 bytes.

## Review of 11 Dec, and what changed

1. Init overran the block (glue zeroed 131,208 bytes one at a time: 1,050,515 cycles). Fixed: `"api": "params"`,
   own entries; start now 2,274 cycles (see costs).
2. L2 range could not hold Flanger, Vibrato and Air Chorus. Fixed: ring 8,928, state 71,524 bytes; all three fit
   The reviewer's suggested 8,886+2 ring would clobber taps (8,914 already changes the output).
3. Nyquist gain 49x. Fixed: ring input limited to full scale, bound checked by `gain`, `fresp` and `props48`.
4. Docs: knobs are A, B, G on a send page; LICENSE sits at the folder root (moved out of `src/`); two
   level cases over 0.5 dB against the OT (below); the edge samples are counted, explained and now bounded.

## The second review (11 December 2026)

Passed; nothing to change before musicians' hardware. Its notes, besides the packaging done here (the scripts that
pointed at a private Selache build are left out, the README is rewritten for the repository):

- `compare_ot.py` reports the 0.5 dB target against the Octatrack and does not enforce it (above).
- Under selsim (L2, cache off) the worst block with all three knobs jumping 0/127 every block costs 17,911 cycles,
  the dearest steady block 16,761; with code in L1 7,621.

## Not done

No unit run. The price stays provisional; on 11 December 2026 `first` was raised from 16,000 to 16,761, the dearest
steady block through the entries in selsim (L2, cache off); `each` stays 16,000 (above the L1 figure, 7,621; a
send-only effect runs on one send at a time). Whether 1.0 is the DT2 send bus's full scale is not verified on
hardware: if the bus carries more than +-1, raise `FX_AIRWINDOWS_CHORUS_FULL_SCALE`.
