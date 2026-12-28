# Shatter testing

## 0.1.1 against 0.1.0, 26 December 2026: the same sound for less DSP time

Everything up to the unit table ran in the DSP emulator on a Mac. Every unit result further down is of 0.1.0; `evidence/cpu-price.json`, `evidence/frame-cost.json` and the pictures in `media/` are of 0.1.1, but for `media/unit-selected.png`, which is of 0.1.0.

What changed: one loop body serves left and right, the knob values stay in registers and one six-word table, CRSH's rate is one shift instead of seven steps, and the sample loop finds LIM's peak itself. r1, r3 and r4 are set to step linearly at the start of every call, so an effect before SHATTER cannot leave them wrapping. Knobs, the FOLD table, defaults and latency are unchanged. The DSP source is `shatter.asm`; `upstream/` is the unchanged import.

| | 0.1.0 | 0.1.1 |
|---|---|---|
| Program words a core | 624 (496 code, 128 table) | 485 (357 code, 128 table) |
| State words | 32 | 38 ($00 to $25) |
| Chip model, whole block, cycles a sample | 410.6 | 275.3 |
| Chip model, a trig inside the block | 434.9 | 300.6 |
| Chip model at the default knobs, whole block | 207.2 | 136.8 |
| Executed instructions a sample, whole block | 233.4 | 187.4 |
| Executed instructions a sample, a trig inside the block | 246.4 | 200.9 |

Dearest setting: MODE SOFT with CLIP, CRSH, DRV and FOLD on and low enough that LIM at 127 still works. The package should declare **201 executed instructions**, which the base books at 7/4: 352 cycles, so eight copies take 2,816 of the 3,120 it has on T5 to T8.

| Check, all in `dsp_host` | Result |
|---|---|
| `identity.py` (part of `verify.py`): 38 cases, 388 renders against pins taken from 0.1.0. Every knob at both ends, every MODE, knobs that jump and ramp, LFO dirt, a trig split after 1 to 15 frames, address registers left wrapping, both cores, eight copies on one core, silence, full scale, -1.0, clicks, DC, the state filled from two seeds | every sample equal |
| The same with the lines that set m1, m3 or m4 taken out | fails for each of the three |
| 60 one-line faults planted in the new source, `identity.py` on each | 54 caught. Of the six others, five change nothing: two clears in init of cells every call writes, a `tst` and a move that repeat what is already there, and the depth of the bit reduction (next section). The sixth takes out init's `clr a`, which the emulator cannot show because it enters init with a at 0 |
| `sdk/cycle-scan/verify_ident.py`, stamped on 0.1.0 | 49 of 49 renders equal; it still ends with DIFFERS because the state words moved |
| 240 more random stereo renders, output and the kept state after every block (mapped to the new cells) | equal |
| `verify.py` | all pass. The comparison of the source text with `upstream/shatter.asm` is now the comparison of the sound with 0.1.0 |
| `perf.py`: eight copies on one core with trig splits, every knob new every 17 blocks, 2 s | no stray write, no clobber, no hang; peak 1,557.3 instructions a sample |

### CRSH does not reduce bits, in 0.1.0 or 0.1.1

Found while comparing, and left as it is because this version keeps the sound. CRSH shifts the sample right by 1 to 12 bits and left again to drop its low bits, but the accumulator is 56 bits wide and keeps them, so nothing is dropped. Taking the two shifts out changes no sample in any of the 388 renders. What CRSH does today is the sample-rate reduction alone. README and the module page say so since 0.1.1. Making the bit reduction work would change the sound of saved projects; that is the author's decision.

### The old unit readings of 0.1.0

- **618 to 639 cycles** (6 December: +14.1 points on T1; `evidence/cpu-price.json` held it until 0.1.1) is not one SHATTER. The core's load rose by 14.5 points when the package was installed and used nowhere, and picking SHATTER on T1 then changed it by -0.4. On 16 December, on another base, installing it changed nothing (`docs/verification/2026-12-16-octatrack-module-load.csv`: 40.42 % against 40.3 % for its neighbours in the list). The likely reason is that the Part under test still named SHATTER on three of T1 to T4, which play dry until the package is installed: 3 x 206.2 = 619. The record does not hold the Part, so this stays an inference.
- **The sweeps of 22 December do not agree with each other**, and no price is taken from them. The three, in the order sweep, steady sweep, audio sweep (cycles; the raw files are not in this repository):

  | | core 1 | core 0 |
  |---|---|---|
  | defaults or as picked | 439.6, 213.3, 375.7 | 206.2, 206.2, 185.3 |
  | every knob at maximum | 681.8, 399.3, 600.7 | 388.0, 465.6, 363.4 |

  Their own note says the meter swung by up to 160 cycles in the first one. The model gives 207.2 and 381 for 0.1.0, which the lower readings are near and the higher ones are not.

0.1.1's own reading of 28 December 2026 is in `evidence/cpu-price.json`: +3 points of DSP load on T1.

### Instruction forms new to the chip in SHATTER

Compared with stock's DSP code, 32 other modules of this repository and 0.1.0, by operation, registers and parallel move. Every operation and every move below runs somewhere already; these pairs are new.

- `add b,a #N,b`, `cmp x0,a n6,y1`, `mac x0,y1,b x:(r)+,y1`, `mpy y0,x0,a x:(r),y1`, `mpy y1,y0,a x:(r),x0`, `mpy y1,y0,a y0,b`, `sub b,a x:(r)+,y1`, `sub b,a x:(r)-n,x0`, `tfr y0,a x0,b`, `tst b a,y0`, `tst b y0,a`.
- The move `b,x:(r)+ b,y0` alone; stock runs it beside a `mac` and a `tfr`.
- A `do` inside the sample loop that ends one instruction before it. Stock has the same.

### Test procedure: shatter 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `4cc9c32dd1a0f5b2d2642967f32d02612830f632dae4affe5cd3fca8e19051b7`. `npm run test:procedure -- shatter --package public/octatrack-modules/shatter/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 37 % on T1-T4 and 45 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (fuzzbox and shatter) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 120.4 dB below the signal; two takes of the old version: 119.8 dB; no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## Version 0.1.0-experimental

Native source: sambanks/octabam `0e2ea1dabfafe11aa4ced362cc6f2e0e41890405`. `import-record.json` lists each copied file with its source Git blob and SHA-256. The full MIT licence and copyright notice remain in `LICENSE` and `upstream/LICENSE`.

The 0.1.0 package is `public/octatrack-modules/shatter/0.1.0-experimental.mwrm`, SHA-256 `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837`.

## Native and host checks of 0.1.0

The pinned Octabam source's `make check REMIX=shatter` passed its runnable checks and restored the shipping image. Its USB runtime check did not run. `tools/verify/verify_shatter.py` passed its control, feedback, limiter, two-instance and runaway checks. The pinned DSP56300 toolchain was `8b731966f9792789adc39fe180a8cf68508f816a`. `make cycles REMIX=shatter` counted 238 DSP cycles/sample per instance. The native build used 494 DSP program words per core, a shared 128-word FOLD table per core, 32 X-state words per instance and 1,644 bytes of native ColdFire code/data with no BSS. Four FX2 instances account for 952 counted cycles/sample before stock work. These are native build estimates, not chip measurements.

`python3 -B sdk/octatrack/modules/shatter/verify.py` passed source parity, instruction decoding, state bounds, deterministic stereo output over a knob sweep, initialized state, exact dry at MIX=0/LIM=0, silence stability at high drive and feedback, CHAOS and LIM output, limiter peak reduction and rails, and two independent instances. Its emulator meter reported 156.6 instructions/sample at defaults. This is a host-emulator count, not a chip measurement.

The DSP cycle scan measured 224.88 decoded instructions/sample and 398.44 modeled DSP56300 cycles/sample at SOFT/max, including 39.5 modeled stalls. Four instances use 960 static cycles/sample before stock work. `npm run perf:audit -- check sdk/octatrack/modules/shatter/evidence/performance.json --stamp` passed. `python3 tools/harness/pressure.py render --remix shatter --top 1 --sample 0 --seconds 2` rendered both core layouts without clobbers, stray writes or hangs.

The cycle record keeps these results. Its source fingerprint was refreshed after removing generated `.raw` audit inputs. DSP source and recorded measurements did not change.

The prior host sound-quality audit reported strong intentional aliasing at extreme drive, fold, clip, crush, feedback and limiter settings. Idle output settled near -41.5 dBFS at that setting. At neutral nonlinear settings with feedback 64, tones stayed within audit limits and idle reached 1 LSB (-138.5 dBFS). A separate DC run measured -58.8 dBFS after 1.5 seconds. These host render results do not prove the Octatrack's audible output. See [sound-quality.md](evidence/sound-quality.md).

## Unit report, 2026-12-06

Tested package SHA-256 `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837` on an Octatrack MKII, OS 1.40C, development twin `5365a52bd14af34b300bfe1c405bf2b45f8b2d2e3c32dd8fff440fc8f9fa8432`. The twin was built locally from the developer's stock OS. No stock OS or firmware was copied into the repository.

`npm run test:procedure -- shatter --package public/octatrack-modules/shatter/0.1.0-experimental.mwrm --share /tmp/modwerk-share.sock --twin /tmp/shatter-dev-base-qualified` passed steps 1-4 and 6-10 on package SHA-256 `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837`. Step 5, emulator rehearsal, did not run because no adapted `ot_emu` session was available. The run started from revision `fa38cd26`; the generated source-package fingerprint refresh was uncommitted during the run, then committed byte-identically as `c4c7451c`. The tested package bytes were unchanged.

`device:test` passed self-test, independent T1/T5 placements, eight SHATTER FX2 instances together, knob sweeps and 12 Part switches. T1 and T5 admitted in 116 ms and 115 ms; the eight-instance run peaked at 540/599 per mille on the two DSP cores. No crash, stall, freeze or skipped track occurred. The 120-second soak passed 2,400 operations at 19.7/second, with CPU max 441. Cost admission passed on empty and medium patterns (55% and 74.5% longest frame, zero dropped renders and stalls). Three-reading unit pricing measured -0.1 frame points at rest and in use, retained as 0%.

The trial rolled back. Inventory returned empty, and Part 1 on A02 matched its saved state. FX2 and FX2 SETUP captures are in `media/`. The LCD showed the documented controls. A temporary trial also ran SHATTER on T1 beside stock DELAY on T2, then two SHATTER instances with different settings for 8 seconds; both health reads reported zero DSP stalls and errors. A USB encoder sweep showed the main controls at their tested extremes and MODE at HARD/CHAOS. SOFT was not verified on the unit. These observations do not judge sound quality.

The exact shipped package was offered in a reversible unit trial. The name-based helper reported `No SHATTER in the FX2 chooser`, but the row was below the stock effects. Scrolling to the bottom of FX2 SETUP and pressing YES selected SHATTER; the LCD showed its controls. That trial rolled back; nothing was kept. `media/unit-selected.png` shows the selected effect. The pattern was silent, so this run proves neither audible output nor effect processing.

On 2026-12-07, the same package ran on an MKII OS 1.40C development twin from revision `816c6e73`. `npm run test:procedure -- shatter --published` passed software, compatibility, DSP model, unit read, scripted unit pass, 120-second soak and unit pricing. A01 Part 1 was the test scene; the medium-pattern stock frame reached 83.5%, and admission reported zero dropped renders and stalls. Pricing reported a 5.3-point first-instance curve charge. The procedure's automatic put-back failed because Bank A Part 2 had changed. Part 2 was reloaded manually; a subsequent restore check confirmed Part 1 on A01 matched its saved state, and the module inventory was empty. Emulator rehearsal did not run. The procedure left steps 11 and 12 open; the submitter's report below addresses them.

A further reversible trial of this package displayed the FX2 controls and FX2 SETUP on the LCD. DRV changed to 50, and LIM changed to 1 from the encoders. The trial reported no crash, stall, freeze or skipped track. It rolled back, and a Part reload restored the saved state. The local USB recorder reported `Octatrack not found`, so this run produced no valid audio capture.

For steps 11 and 12, the submitter reported that all requested checks passed: the FX2 and FX2 SETUP controls, a second SHATTER instance, scenes, MIDI, listening, and an earlier audio recording. He also reported a Keep, Part save and reload, and power cycle with SHATTER. These are his reports, not agent measurements. The unit was away from the USB link after the reported power cycle, so no independent post-cycle inventory or Part read was possible. The long RAM trial was stopped; its rollback could not be confirmed while the unit was away.

Earlier MAIN/CUE takes ran while the pattern was silent and Shatter was not selected. MAIN held constant near-zero values and CUE was zero. Those local takes prove nothing about audio; the submitter's later report is recorded separately above.

An earlier RAM boot failed to restore USB on its first attempt; power cycling restored the flashed base. The corrected development twin completed the tests above. This recovery is recorded separately from the module result.

## Edge cases

| Case | Result |
|---|---|
| Signed FOLD coefficients, both DSP layouts, deterministic sweep, dry path, silence, feedback and limiter | Host verifier and native checks passed; see above. |
| FX2 instances across both cores, including eight together | Passed `device:test`; no crash, stall, freeze or skipped track. FX1 is outside this module's declared FX2 location. |
| SHATTER beside stock DELAY; two SHATTER instances with different settings | Passed 8-second USB trials on T1/T2 and T1/T3; zero health stalls/errors. |
| Empty and medium pattern admission; 120-second changing-load soak | Passed on the published package; A01 medium-pattern stock frame reached 83.5%, with no dropped renders or stalls. |
| SHATTER selection in FX2 SETUP | Passed manually by scrolling below the stock FX2 rows and pressing YES. The name-based helper did not find the row. The trial rolled back. |
| DSP FULL, near-full module pool, delay-buffer pressure, receiver-window boundary | Not tested on hardware. The module declares no delay buffer; the eight-instance test is not a full-pool proof. |
| MAIN/CUE recording with sustained input | Earlier local takes were invalid, and the local recorder could not find Octatrack on 2026-12-07. The submitter reports an earlier recording passed; its file was not reviewed here. |
| Audible output, MIDI, scenes, saved project/Part reload and power-cycle persistence | The submitter reports that listening, MIDI, scenes, Keep, Part save and reload, and power cycle passed. No post-cycle USB read was available. |
| USB set containing Shatter and Analog BD | Refused by the development base with `RUNTIME_CONFLICT`; no set was kept and combined playback was not tested. No base changes made. |
| Developer's installed module set | Not tested. |

## Submitter's test still needed

Ilia reported that the requested manual checks, listening, Keep, Part save and reload, and power cycle passed. He did not provide a post-cycle USB read. The current base refused a combined SHATTER/Analog BD set with `RUNTIME_CONFLICT`; this remains a known pairing limit. Card placement and the developer's installed module set remain untested.

### Limit of the comparison with 0.1.0

CRSH is identical for every knob value from 0 to 127. A CRSH word with bit 23 set, which no path of the firmware is known to send, takes another rate than in 0.1.0.
