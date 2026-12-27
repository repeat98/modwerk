# Shatter testing

## Version 0.1.0-experimental

Native source: sambanks/octabam `0e2ea1dabfafe11aa4ced362cc6f2e0e41890405`. `import-record.json` lists each copied file with its source Git blob and SHA-256. The full MIT licence and copyright notice remain in `LICENSE` and `upstream/LICENSE`.

The shipped Modwerk package is `public/octatrack-modules/shatter/0.1.0-experimental.mwrm`, SHA-256 `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837`.

## Native and host checks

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
