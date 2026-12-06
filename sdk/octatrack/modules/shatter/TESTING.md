# Shatter testing

## Version 0.1.0-experimental

Native source: sambanks/octabam `0e2ea1dabfafe11aa4ced362cc6f2e0e41890405`. `import-record.json` lists every copied file with its source Git blob and SHA-256. The full upstream MIT licence and copyright notice remain in `LICENSE` and `upstream/LICENSE`.

The exact Modwerk package used for the successful hardware trial and captures was `/private/tmp/shatter-modwerk-dev/shatter-238.mwrm`, SHA-256 `ec756c7f2f6974f32cdb7649ff869ba633604ebe1c4ae39a86bb68b48d724220`. The package was built from the same source as `shatter.mwrm`.

Build command and declared budget: `npm run module:dev -- shatter --build-only --cycles 238 --cycles-kind modeled --state 32 --out /private/tmp/shatter-modwerk-dev/shatter-238.mwrm`.

## Native build and comparison

The pinned Octabam source's `make check REMIX=shatter` passed its runnable checks and restored the shipping image. Its USB runtime check skipped because no unit was connected. `tools/verify/verify_shatter.py` passed its control, feedback, limiter, two-instance and runaway checks.

The pinned DSP56300 toolchain was `8b731966f9792789adc39fe180a8cf68508f816a`. `make cycles REMIX=shatter` counted 238 DSP cycles/sample per instance. The native build uses 494 DSP program words per core, a shared 128-word FOLD table per core, 32 X-state words per instance and 1,644 bytes of native ColdFire code/data with no BSS. These are native build estimates, not Modwerk package or chip measurements. Four FX2 instances account for 952 counted cycles/sample on one core before stock work.

`python3 tools/harness/benchmark_stock_dsp.py --blocks 4096` measured stock effects on the pinned stock image. LO-FI was the closest functional comparator at 275.4375 executed instructions/sample. DJ EQ was the dearest stock effect at 293.375. These DSP-host instruction counts are not chip cycles.

## Modwerk DSP checks

The Modwerk manifest copies each nonnegative FOLD table coefficient from Y1 to X0, then multiplies it by the signal sample with a signed DSP instruction. This keeps the fold calculation within the module and leaves shared Octabam build tools unchanged.

`python3 -B sdk/drafts/shatter/verify.py` passed source parity, instruction decoding, state bounds, deterministic stereo output over a knob sweep, initialized state, exact dry at MIX=0/LIM=0, silence stability at high drive and feedback, CHAOS and LIM output, limiter peak reduction and rails, and two independent instances. Its emulator meter reported 156.6 instructions/sample at defaults. That is a host-emulator count, not a chip-cycle measurement.

The host `fx:audit` renders show strong intentional aliasing at extreme drive, fold, clip, crush, feedback and limiter settings. Idle output settles near −41.5 dBFS at that setting. At neutral nonlinear settings with feedback 64, tones stayed within audit limits and idle reached 1 LSB (−138.5 dBFS). A separate DC run measured −58.8 dBFS after 1.5 seconds. These host renders do not prove the Octatrack's audible result.

The package contains 2,412 bytes of code/data, 552 DSP words, 238 modeled cycles and 32 state words in FX2. The 238-cycle value comes from the pinned native build, not a Modwerk hardware measurement.

A later deterministic rebuild produced `shatter-final.mwrm`, SHA-256 `bfdda27e7438896ebd34c5924e191078666fb0a9c92a00d665eef08266ac516f`. It differs from the hardware-tested package by one MWRM header byte: the DSP init offset changed from 2 to 3; image, relocations and DSP words are identical. A repeat build produced the same new hash. The unit test could not start on this rebuilt package because the base reported `The Octatrack is busy; its installed module set could not be confirmed.` The hardware evidence below applies to the earlier `ec756c7f…` package only. The rebuilt package is not hardware-qualified.

After the developer rebooted the unit, the full procedure was retried with `shatter-final.mwrm`. The unit answered status and inventory, but `device:test` again stopped before trial because the base could not confirm the installed module-set identity. Shatter remained in inventory. The procedure restored A02 Part 2 unchanged; dirty Part 1 remained at its original working and saved hashes. Record: `/private/tmp/shatter-release-procedure-2026-12-05-f/procedure.md`. No soak, unit cost run, or manual test ran on the rebuilt package.

On 6 December, `npm run test:procedure -- shatter --share /tmp/shatter-release-share.sock` rebuilt the catalog USB package and reached the unit. The unit again refused before trial with `The Octatrack is busy; its installed module set could not be confirmed.` Software checks, compatibility, package build, unit status, inventory and Part read passed; the script restored A02 Part 2 unchanged. Dirty Part 1 stayed untouched. Shatter remains in the unit inventory. No device test, soak, unit cost run, or manual check ran. Record: `/var/folders/sg/1jwbnfbs6_34d8qg69b_28rc0000gn/T/modwerk-procedure/shatter-2026-12-05-42176af1/procedure.md`.

`npm run test:procedure -- shatter` was repeated after the reboot on 5 December 2026 with rebuilt package `bfdda27e7438896ebd34c5924e191078666fb0a9c92a00d665eef08266ac516f`. It stopped before trial at `device:test`: `The Octatrack is busy; its installed module set could not be confirmed.` No test result is claimed for this package. The saved Part 2 was restored unchanged; dirty Part 1 stayed untouched. Full record: `/private/tmp/shatter-release-procedure-2026-12-05-f/procedure.md`.

An earlier catalog USB package used SHA-256 `a8098c07331fe0a4734f91cbbfbabee6b1a357e7b494c326ae68d76349bfb3f8`. The procedure log above names that build: the identity check failed before trial, so it has no hardware test result.

The current source uses signed multiplies for the FOLD table and ships as package SHA-256 `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837`. On 6 December, the procedure was retried with `/tmp/shatter-release-share.sock`, but preflight stopped before software checks because the unit answered `the unit is away`. No test ran on this package. Record: `/var/folders/sg/1jwbnfbs6_34d8qg69b_28rc0000gn/T/modwerk-procedure/shatter-2026-12-06-bdbc616e/procedure.md`.

After reconnecting, the same package reached a development twin of base `880958086c8fe3f1` on the MKII. `test:procedure` first stopped at its software gate: the stale performance stamp, then a doctor error that repeated the Octatrack qualification failure under the other Shatter for the Zoom pedal. The Modwerk DSP source was measured again and stamped below. The unit phase was then run directly with the procedure's own `--unit-phase` command, under the unit queue. Preflight and unit read passed. `device:test` stopped before trial: `The Octatrack is busy; its installed module set could not be confirmed.` No current-package DSP execution, soak or cost reading is claimed. Inventory still named Shatter before and after the attempt. A02 Part 2 remained byte-identical to its saved copy; dirty A01 Part 1 was untouched. The unit was RAM-booted back to its starting base `eb6679620d0c9ed7`. Evidence: `/private/tmp/shatter-unit-phase-20261206/unit-steps.json` and `device-test.md` in that folder.

A fresh development twin `117eb07f2ebc8040` booted from RAM with an empty inventory and no saved modules. On that twin, the same package `7d11bcdb…` passed the procedure's unit phase: `device:test` ran all eight instances, knob sweeps and 12 Part switches with no crash, stall, freeze or skipped track. The 120-second soak passed 2,400 operations. `device:price --write` measured three 8-second readings per state and admitted SHATTER alone on the empty and medium patterns, with 0 dropped renders and 0 stalls. The instance curve reported first 4.6 and each 4.6 points of a frame. Trial rollback left inventory empty; A02 Part 2 was reloaded to its saved bytes, and dirty A01 Part 1 was untouched. The unit phase record is `/private/tmp/shatter-fresh-unit-phase-20261206/unit-steps.json`; pricing is in `evidence/cpu-price.json` and `evidence/frame-cost.json`.

During a separate reversible trial of this package, USB LCD captures of the FX2 control and FX2 SETUP pages matched the README and were saved in `media/`. The trial was recovered, inventory returned to empty, and A02 Part 2 was reloaded to its saved bytes. An attempt to record MAIN/CUE through the local `rec` tool returned `Octatrack not found`, so no audio capture or dropout claim is made. The unit was left on the fresh development twin for the remaining clean-commit procedure.

## Performance and stress

`node scripts/cycle-scan.mjs record shatter` scanned the current Modwerk DSP source in an isolated Octabam tree with a freshly built `-steptrace` host. SOFT/max measured 224.88 decoded instructions/sample and 398.44 modeled DSP56300 cycles/sample, including 39.5 modeled stalls. The two signed-FOLD moves add two instructions/sample to the prior source. This is a cycle model, not a chip measurement. `npm run perf:audit -- check sdk/octatrack/modules/shatter/evidence/performance.json --stamp` passed on source `243aeec6d625…`. The native static count of 238 plus the two one-word moves is 240 cycles/sample before stalls; four instances use 960 of the 3,120-cycle budget before stock work.

`python3 tools/harness/pressure.py price --remix shatter --out out/shatter-performance` reported four instances per core at 952 static cycles/sample. `python3 tools/harness/pressure.py render --remix shatter --top 1 --sample 0 --seconds 2 --out out/shatter-performance` rendered both core layouts without clobbers, stray writes or hangs. Host peaks were 848.9 and 850.8 instructions/sample per core for four instances.

`python3 tools/harness/stress_project.py --remix shatter --source '/Users/iliamurzinov/projects/octabam/template_project/!DEF_N1'` generated eight FLEX tracks, three LFOs per track, 12 lockable FX2 controls, 1,024 trigs and 20,944 parameter-lock bytes. `ot_emu` rendered 2,500 frames from that project with nonzero audio. This stress run was on native Octabam, not the Modwerk package or hardware. It does not prove ColdFire event delivery or chip load.

## Hardware report

5 December 2026, Octatrack MKII, OS 1.40C, private development twin `880958086c8fe3f1`, built from the local stock OS. The exact package above passed `device:test` for 90 seconds. It exercised two independent T1/T5 instances, all eight instances at once, knob sweeps and Part changes. The device test reported no crash, stall, freeze or skipped track. Peak readings with eight instances were CPU 358 permille, DSP core 1 486 permille (peak 497), DSP core 0 571 permille (peak 714), and longest frame 421 µs. The scripted test rolled back. Inventory was empty afterwards.

`test:procedure` completed on the exact package through unit restore. It ran the named medium pattern in A01 with six tracks and STATIC samples on T2/T5, and used clean A02 Part 2 as its restore point. Steps 1, 3, 4, and 6–10 passed. Step 5 was deliberately skipped (`--no-emulator`). Step 11 manual checks and step 12 submitter checks remain open. Full record: `/private/tmp/shatter-release-procedure-2026-12-05-e/procedure.md`.

The procedure's scripted unit pass tested T1/T5 instances, all eight instances together, knob sweeps and 12 Part switches. It reported no crash, stall, freeze or skipped track. The 120-second soak completed 2,400 operations at 19.7 operations/second with no failures. Unit cost admission passed against the medium scene; see `evidence/cpu-price.json` and `evidence/frame-cost.json` for generated readings. The procedure restored A02 Part 2 with working bytes equal to saved bytes and no installed modules. Part 1 was not used or changed.

After the procedure, separate manual trials were recovered to normal base operation. Part 2 was reloaded to its saved start hash `6b14c3caf4ef9803`; Part 1 remained at its original dirty working/saved hashes `7e1fb4f3ae02050e` / `e8684d310886d4ce`. The module is still in the unit's RAM inventory: removal and the rebuilt-package test returned busy, so it was left installed rather than changing another Part. No saved Part bytes changed in recovery. The rebuilt package retry is recorded in `/private/tmp/shatter-release-procedure-2026-12-05-e/procedure.md`.

USB captures show the FX2 controls and setup labels. Manual MODE selection was verified on the setup screen: from HARD, `enc A+10` displayed CHAOS; `enc A-5` displayed SOFT; another `enc A-5` displayed HARD. The screen refresh needed a one-second wait after each encoder command. Captures are saved as `evidence/hardware-mode-hard.png`, `evidence/hardware-mode-soft.png` and `evidence/hardware-mode-chaos.png`. No listening judgement, Keep, power cycle, reboot persistence, MIDI/scenes/recording, or Analog BD coexistence is claimed. No firmware flash or power cycle was performed. The declared Analog BD conflict remains because the current base refuses that pairing; changing the base is outside this module task.

## Remaining release gates

- Run the full procedure from a clean commit on the current catalog package hash `7d11bcdbb66ad5e9d58c1d041a5d52550abbcbb952d5b0de2625365002f82837`. Preserve the dirty Part 1.
- Complete remaining step 11 edge cases: memory saturation/adjacent delay, USB MAIN/CUE capture and saved-project lifecycle checks; record each result truthfully.
- Submitter must judge sound and timing, test MIDI/scenes/recording, coexistence with their installed modules, and decide whether to Keep and power-cycle. These require the submitter's hands and ears.
- Complete the module release checks only after those stages. Current base refusal of Analog BD is an explicit declared conflict; do not change base code here.

The module is not release-qualified yet.
