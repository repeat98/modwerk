# Mini Verb 0.3.0-experimental testing

22 December 2026. The DSP and
controls are in `bedce2b871c26dd61ab75dee0fbde224bbfa6419`. See the
[0.2.3 record](evidence/testing-0.2.3.md) for earlier measurements and
the [published source](upstream/miniverb-0.2.3.asm) used for comparison.
The old owner approval applies only to that release.

## On an Octatrack MKII, 22 December 2026

The owner's MKII on OS 1.40C, RAM-booted on development twin `3351c9f0` of base
0.8.10 (main 96c1e8746), bank C, Part 1. Package SHA-256 `074588de5985076595cc405fab46cdad2ba32aebe01058e2f1ec57b2a654a867`.
Every test rolled back, and the installed module set was unchanged afterwards.
**Nobody listened to the result**, by the owner's choice.

**Instances.** With Mini Verb picked on all eight tracks (FX2), the guard admitted five and **refused T4, T7 and T8**.
The released 0.2.3 was refused on the same three in the same scene. All five playing: CPU 65.9 %, DSP peaks 77.4 %
on T1–T4 and 69.9 % on T5–T8 (0.2.3: 82.0 % and 72.0 %). 12 of 12 Part switches ran their own effects.

**Cost.** Nothing measurable on the CPU, installed or in use. On T1 the DSP meter rose 12.9 points. The guard still
charges the 397 modeled cycles with its 7/4 margin. Alone it was admitted on the empty and the medium pattern
(longest frames 70.1 % and 85.8 %), with no dropped render and no stall.

**Soak.** 60 s, shortened from 120 s by the owner. 1,200 MIDI messages (236 starts and stops, knobs, mutes, scenes and the crossfader) with the
effect confirmed on T1 and T5 before and after. No crash, stall or frozen frame, CPU meter at most
62.9 %. Its program changes never reached the sequencer, so the soak did not cover pattern changes.

**Rollback.** Each USB test rolled back to normal. The `needs-recovery` state seen in the emulator (below) did not occur.

Not tested: Keep and a power cycle, Part and project recall, an MKI, the full `test:procedure` run and long sessions.

## What changed

RATE uses the SDK’s wide stepped dial. It keeps the original eight labels,
default 2 and parameter range. SETUP A selects the name of F and changes
the routing without writing new defaults. In the DSP, only value 1 in the
upper field of the first packed SETUP pair selects SEND. I checked the
0.2.3 descriptor recipe and its OS 1.40C donor. The recipe leaves SETUP A
alone and the donor defaults it to zero, so an unchanged default loads
as MIX. Actual Part recall and any non-default saved bytes still need a unit.

Let F be the smoothed level and S the send mode weight. Feed the original
tank with input scaled by `1 − S + S × F`. The output is
`dry + F × (1 − S) × (wet − dry) + S × wet`. The first processed block
starts in the requested mode. Later changes ramp over 256 samples (5.8 ms),
including across split calls. Four spare words in the existing X block
hold the step, negative send weight, mix weight and initialization flag.
The ring and 128 dry calls on startup are unchanged.

The scheduling and short immediates come from Yves Rosius’s work in
[sambanks/octabam](https://github.com/sambanks/octabam) via
[#2027](https://github.com/repeat98/modwerk/pull/2027) (05971e11, af7f4112,
0a85c45d and 9268e8ed). This version also reads taps alongside arithmetic
and keeps the common branch input in a register.

## Emulator LCD and rollback

Reproduced [#3158](https://github.com/repeat98/modwerk/issues/3158) on the
0.2.3 package. Both endpoint labels changed while the pointer stayed near
the bottom. With the new development package on the MKII panel, OS 1.40C,
the pointer swept the dial. After selecting Mini Verb in T1 FX2, turn E
down to the stop and issue 15 increments of `encE+3` 300 ms apart. Observed
0.34, 0.67, 1.01, 1.35, 1.68, 2.02, 2.36 and 2.69 in order. FUNC + FX2,
A, FX2 changed F from MIX to SEND and back. [Capture record](media/capture.json)
identifies the temporary package, development base, emulator and sequence.

The timed trial returned `needs-recovery` on rollback in disposable sessions,
including after choosing NONE. This also happened with the published
package on an earlier development base. The 35-second trial logged no
crash, stall, freeze or skipped track. Longer sessions logged a CPU notice
and no fault. Enabling emulated DSP did not resolve rollback. The sessions
were stopped. It did not occur on the unit; the cause in the emulator remains open.

## Native DSP regressions

Run from the checkout with the disposable SDK, original OS extraction and
DSP tools configured as in the effects guide. Use private output paths.

```sh
M=sdk/octatrack/modules/miniverb
python3 -B "$M/test_controls.py"
python3 -B "$M/verify.py" --sdk "$OCTABAM_ROOT" --stock "$STOCK" --output "$WORK/verify"
python3 -B "$M/verify.py" --sdk "$OCTABAM_ROOT" --stock "$STOCK" --output "$WORK/routing" --send-only
python3 -B "$M/benchmark.py" --sdk "$OCTABAM_ROOT" --output "$WORK/benchmark" --asm "MINIVERB=$PWD/$M/miniverb.asm"
npm run perf:audit -- check "$M/evidence/performance.json"
node scripts/cycle-scan.mjs record miniverb
node scripts/cycle-scan.mjs check
```

Three host tests passed. The native run passed 77 gates. It started before
the version metadata and the new routing tests were added. The same DSP
source (SHA-256 `8b9a0322c7b564d762bcbfa7147d849a2a27de9ae30b7d8547b06b1049c1ef10`)
passed the additional routing and packed-parameter tests separately.

- MIX matches 0.2.3 sample for sample with the six controls moving at
  splits 0 through 15 on both cores, eight concurrent instances, and
  0.9 full-scale input at MIX 32, TONE 0, 64 and 127 with split 7.
- SEND 0 from startup is exact dry. At 127 the first hit retains dry.
  At 64 the measured tail energy is 0.24985 of full send on either core.
  After closing SEND, subtracting a matched tail leaves only the dry second
  hit. Switching from MIX 0 to SEND 0 reveals an existing tail and
  switching back restores dry.
- All eight outputs match isolated renders. With only one input excited
  the other seven stay silent. The ring guards pass and catch the old
  0.2.2 write beyond the ring. Dirty initialization, hot-input mixer,
  tone endpoint and slew checks pass.
- The eight-track, 12-slot stress test ran 5,513 blocks, with zero clobbers,
  hangs or clipped samples. The first 2,048 blocks of every output matched
  the render with the spare slots at zero. This comparison was checked
  separately and added to verify.py. A second render moved all seven active
  controls over 82,688 blocks (30 seconds). Both peaked at 23,192 instructions
  per core per block. Parameter files exercise the DSP side of automation.

## Cost and memory

| Measure | 0.2.3 | 0.3.0 |
| --- | ---: | ---: |
| Program words | 538 | 541 |
| Static sample-loop words | 411 | 397 |
| Cycle scan including modeled stalls, default | 640.94 | 565.13 |
| Cycle scan including modeled stalls, worst sampled setting | 698.56 | 622.75 |
| Executed instructions/sample, one instance, highest observed | 362.75 | 358.125 |
| Executed instructions/core/16 samples, four moving instances | 23,488 | 23,192 |

The [performance record](evidence/performance.json) compares 4,096 blocks
per setting, split and core with the same null stub subtracted. Both cores
peak at TONE 0 with split 1. SPRING REV reached 314 (1.14× for Mini Verb).
Four times 397 leaves 1,532 of the 3,120 static budget for other processing.
The stall model sweeps six MODE cases here and swept 24 RATE cases in
0.2.3. Its scratch image lacked the FX2 dispatch entry, so the scan used
benchmark.py’s payload A with the same assembled program and entry points.
The modeled reduction is about 11%. No hardware speed or capacity claim
follows from these software figures. The 32 X words and 15,870 Y words per
instance are unchanged. The last 514 words of the 16K slot remain untouched.

## Audio audit

Used `npm run fx:audit -- plan DIR --tail 12` and
`npm run fx:audit -- check DIR RENDERS` with the default limits. Settings
were DECAY 104, DAMP 70, TONE 0, MOD 0, RATE 2 and F 127. After a dry
start of 512 silent blocks, prepend 14 complete 32,768-frame cycles of
each test waveform to let the tank settle. Omit the prefix from the FFT
input. The short default window included the reverb building up, and the
default three-second idle window ended with the tail still at −37.7 dBFS.

All 12 MIX outputs, including noise and idle, matched 0.2.3 byte for byte.
Both modes passed DC, had zero tone samples on the rails and reached
−108.4 dBFS after the 12-second tail. One tone still failed the −60 dBc
aliasing threshold at 2,701 Hz and −1 dBFS (MIX −30.4 dBc, SEND −49.0 dBc).
The same MIX result and up to 14.5 dB of mono cancellation at that
frequency occur in 0.2.3. At −12 dBFS all four tones passed the aliasing
threshold in both modes. Keep headroom for dry plus return. Listening and
the earlier THRU noise report #428 remain unverified.

## Package and test procedure

Built the source packages from commit `acddba19cfb2616bdafa75fd296b4c095b852e50`
with `scripts/build-modules-isolated.sh` and imported them with
`npm run modules:import -- DIR --development`. Rechecking with
`--check-only --verify-existing` passed. The original 411-word budget
reproduced the emulator package byte for byte. The measured static budget
of 397 changed only byte 46 (one-based). The draft USB package is
`public/octatrack-modules/miniverb/0.3.0-experimental.mwrm`, 3,014 bytes,
SHA-256 `074588de5985076595cc405fab46cdad2ba32aebe01058e2f1ec57b2a654a867`.
The original package and this build produced identical PNGs at all eight
checkpoints of the capture sequence. The 40-second emulator trial logged
no crash, stall, freeze or skipped track and the same rollback refusal.
The standalone recipe pin test
and `npm run octatrack:module-packages -- --check` passed, including
byte-identical Tape Echo and Euclid packages after updating their input hashes.


`npm run test:procedure -- miniverb --target emulator` stopped at step 1,
module doctor. Steps 2–12 did not run through that command. Compatibility,
the development package, UI and DSP were exercised independently. The
compatibility check covered 88 active modules and 3,828 pairs without a
problem. Release approval, current CPU price, frame cost and a real-unit
procedure are outstanding. Before release, test the actual final package
on both DSP cores, check saved 0.2.x Parts default to MIX, use different
modes on two tracks, automate F, change Parts, save and reload, power
cycle, check USB removal and record the step 9 measurements.

Not tested on a unit: no Octatrack was connected for this draft.

### Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| RATE positions | Eight values used to occupy a fraction of the arc | Sweep E on the emulator LCD and check each label and position | pass |
| MIX compatibility | New arithmetic can change rounding or timing | Compare against 0.2.3 on both cores with moving controls at every split and hot inputs at split 7 | pass |
| Select SEND and return | The visible label and DSP routing must agree | Toggle SETUP A, check F both ways and render transitions on both cores | pass |
| Close SEND between hits | Muting the return cuts the tail, and leaving the input open reverberates the next hit | Compare matched one-hit and two-hit renders at F 0, 64 and 127 | pass |
| Packed parameters and cross-track leakage | SETUP A shares a parameter word and each track needs independent state | Eight instances with all 12 slots changing, dirty memory, 15,870-word guard and isolated reference renders | pass |
| Hot sustained tone | Adding the return reduces headroom | Run the standard audio audit with extra settling time at 2,701 Hz and −1 dBFS | fail |
| Timed test rollback | A rejected rollback can leave the test module loaded | Select NONE and end the emulator trial, compare against the published package | fail |
| Part, project, reboot, automation and cost | The new selector and DSP need real-unit coverage | Load old and new Parts and exercise locks, scenes, LFOs, persistence and device metering | not run: no Octatrack connected |
