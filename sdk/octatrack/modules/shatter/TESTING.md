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

## Existing unit report

The prior scripted report used the shipped package above on an Octatrack MKII running OS 1.40C, development twin `117eb07f2ebc8040`. The test passed two independent instances, all eight instances together, knob sweeps and Part changes with no crash, stall, freeze or skipped track. The 120-second soak passed 2,400 operations at 19.7 operations/second. Unit cost admission passed on empty and medium patterns with no dropped renders or stalls. The run rolled back, left inventory empty and restored A02 Part 2 to its saved bytes. The dirty A01 Part 1 remained unchanged. FX2 and FX2 SETUP captures are in `media/`.

Procedure steps 1-4 and 6-10 passed on that package. Step 5, emulator rehearsal, did not run. During finalization, I built a development twin from the local OS 1.40C file and staged it to the Octatrack MKII over USB. The unit armed RAM boot as twin `17a2515edba963d2…`, then did not return on USB within 60 seconds. No module test steps ran on this twin. The test procedure and manual steps 11-12 remain open.

Recorded procedure command: `npm run test:procedure -- shatter --package public/octatrack-modules/shatter/0.1.0-experimental.mwrm --share <device-socket>`.

## Manual tests still needed

Step 11, agent by hand, remains open. On the shipped package in a reversible trial:

- Confirm the FX2 control labels and setup labels match the screenshots. Turn each control through its useful range and check that MODE shows HARD, SOFT and CHAOS.
- Check SHATTER beside DELAY and with multiple SHATTER instances. Try the highest-load track layout and confirm every assigned track still renders.
- Record MAIN and CUE over USB, then check the recording for signal, dropouts and channel routing.
- Load and reload a saved project and switch Parts. Confirm each Part keeps its own SHATTER settings.

Step 12, the submitter's own test, remains open. Ilia must judge the sound and timing, test MIDI and scenes, check coexistence with his installed modules, then decide whether to Keep and power-cycle. Record only results he confirms.

USB installs give SHATTER and Analog BD separate effect IDs. The manifest declares no conflict. Card placement has not been tested.
