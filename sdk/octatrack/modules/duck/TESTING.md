# DUCK 0.6.0-experimental — local KEY prototype

Run generate.py --check and verify.py in the SDK environment. The DSP tests cover both key bus regions, all eight muted and unmuted sources, a missed beat, unmute during a tail, a threshold rejection, long recovery, and split blocks. ColdFire tests cover mute, solo and cue bits. The two stream halfwords carry phase and a blocked-track mask. Existing T2 FX2 in the test project reported E and F as zero on 0.5.0. KEY 0 and out-of-range values are treated as OFF. No claim for arbitrary legacy Parts.

The earlier qualification record applies to 0.5.0. The MUTE screenshots show the 0.6.0 build below. The private prototype has a modeled budget of 120 cycles and 13 state words per slot. It has not been qualified for publication.

## MUTE switch, MKII on 30 December 2026

Private package SHA-256 `690a955b1319da7aa6fbf79ab40d10c14f8a8452a65d46954b5a739856a49046`, 7054 bytes. SETUP A maps 0 to ON and 1 to OFF. Only 1 opts out. The upper stream byte retains solo exclusions. The host checks both cores, all key tracks, invalid legacy values, switching mid-envelope, unmute during a tail and KEY OFF.

RAM twin 2db94123, USB Audio 0.4.3, A01 at 120 BPM. T2 FX2 with KEY T5, AMT 100, HOLD 34, REL 60, RATE 1/4, THR 0. FUNC + FX2 showed MUTE and encoder A selected both labels. With T5 muted via FUNC + T5, the mixer mask remained 0x1000. Aligned two-second T2 excerpts on both channels matched AMT 0 within 3.6e-7 full scale at ON before and after the switch. OFF reduced RMS by 4.46 dB on the same passage. No fault logged during the timed run. Both working and saved Part matched their respective starting bytes. No install or hardware persistence test.

### Previous KEY prototype

Private USB package SHA-256 `5d010e053f8ba83faef5f1da879a7fd12140ce42ff8e50ccdaa772fc468937ea`, ABI 9, 6926 bytes. MKII diagnostic only, not qualified for release. A synthetic eight-second run at 120 BPM with AMT 95, HOLD 20, REL 60, RATE 1/4, KEY T5 produced twelve dips. All four muted hits from 4 to 6 seconds left the gain at unity.

## MUTE build performance

Run `python3 -B perf.py` in the module directory, then `npm run perf:audit -- check sdk/octatrack/modules/duck/evidence/performance.json --stamp` at the root.

| Host check | Result |
| --- | --- |
| DSP | 66.2 instructions/sample measured with the split fixture. Eight instances budget 960 of 3120 per core. |
| Stock comparison | Historical COMPRESSOR 71.875 instructions/sample. Chip stalls excluded. |
| Stress | Eight tracks, three LFOs, twelve locked slots, two seconds, no register clobber or hang. |

## Previous KEY prototype diagnostic, 29 December 2026

On 0.8.13 with 13 live modules, the timed swap on T2 FX2 accepted KEY 5. The player reported continued pumping with the kick muted. The readback at the time of the report was stopped and unmuted. This run had no audio capture. The report remains open.

With the same package and USB Audio 0.4.3 on RAM twin 2db94123, A01 at 120 BPM, T2 FX2, T5 KEY, AMT 100, REL 60, RATE 1/4 and THR 0, both MIDI mute (HOLD 25) and FUNC + T5 (HOLD 34) produced mixer mask 0x1000. Three muted passes matched the AMT 0 reference on T2 and MAIN after alignment within 2.4e-7 full scale. Unmuting restored the dip. KEY OFF kept pumping with T5 muted. The working and saved Part each matched its own starting bytes.

**Failed timing check.** The twin reported one held late frame entry during playback at boot +92 s, less than 110 µs late, CPU 63.5%. The cause is undetermined. Repeat on an isolated baseline and on the full module set before release.

# DUCK 0.5.0-experimental

## Offline measurements, 2026-12-29

USB draft SHA-256 `3ee561d85568f581df96cae165c746b510b30dd200ac0bc41e7772d02d377fd8`, 5904 bytes, ABI 9. The offline procedure passed software checks, package identification and the DSP cost model. No emulator was used.

- Run `python3 -B generate.py --check` and `python3 -B verify.py` in the module folder with the SDK toolchain. The host now checks entry on step six, the final swing bit under an eight-step master and continuity through odd-length loops. The DSP tests step AMT and HOLD at a fixed phase on a 4,000,000-count input. The first changed sample moves by at most 62,501 counts. Both edits reach silence. The initial cut and the first block after a wrap still pass the silence checks.
- ## MUTE build performance

Run `python3 -B perf.py` in the same directory. See [the record](evidence/performance.json) for the phase, split and control cases. One shared 225-word program uses six X words per slot, up to 48 per core or 96 across 16 slots. No delay region. Eight simultaneous voices on one simulated core test memory and execution only. The physical unit determines how many can be admitted.
- Stock reference from the SDK stock benchmark on both local images with a matching null stub. The additional split runs use the same source, 4096 blocks and positions 0 and 4. No audit limits changed.

```text
npm run --silent perf:audit -- check sdk/octatrack/modules/duck/evidence/performance.json --stamp
✓ record          dsp record for duck@0.5.0-experimental
✓ cycles          8 x 60 = 480 of 3120 per sample per core (15%), measured 44.9 per instance
✓ stock benchmark 44.9 vs COMPRESSOR 71.875 (0.62x); the dearest stock effect is 330.75
✓ stress          8 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang

```

## Audio audit

Run `npm run fx:audit -- plan "$OUT/signals" --tail 1` from the root, `python3 -B perf.py --audit "$OUT"` from the draft, then `npm run fx:audit -- check "$OUT/signals" "$OUT/renders"` from the root. Use an absolute output directory. AMT 100, HOLD 50, REL 50, RATE 1/4 at a fixed 75% phase yields half gain. The table measures a stationary gain. Moving envelopes intentionally add sidebands. The six-second preview rendered identically to 0.4.0 at the documented settings.

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -18.0      <-140     <-140    -128.5     <-140       0  ok
tone-1100hz-1db             -7.0      <-140     <-140    -139.6     <-140       0  ok
tone-2701hz-12db           -18.0      <-140     <-140    -128.5     <-140       0  ok
tone-2701hz-1db             -7.0      <-140     <-140    -139.6     <-140       0  ok
tone-5301hz-12db           -18.0      <-140     <-140    -128.5     <-140       0  ok
tone-5301hz-1db             -7.0      <-140     <-140    -139.6     <-140       0  ok
tone-9102hz-12db           -18.0      <-140     <-140    -128.5     <-140       0  ok
tone-9102hz-1db             -7.0      <-140     <-140    -139.6     <-140       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -66.0 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -67.1 dBFS after 1.5 s (limit -45)  OK
```

## Hardware qualification

### Test procedure: duck 0.5.0-experimental, 2026-12-29

Build: revision `30c5fc79db30`, package `duck.mwrm` SHA-256 `3ee561d85568f581df96cae165c746b510b30dd200ac0bc41e7772d02d377fd8`. `npm run test:procedure -- duck --package $PACKAGE --share $SHARE --out $OUT --soak-programs 0-3 --soak-pc-channel 11 --soak-auto-channel 11 --pick-pattern 2 --measure-pattern 1 --scene 'A02, Part 1, stopped'`, 548 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft duck` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: no adapted ot_emu: build it once (scripts/octatrack-emulator/README.md) and set MODWERK_OT_EMU to it, or pass --emulator OT_EMU; no development twin: build one outside Git (docs/OCTATRACK_DRIVING.md, the first paragraph) and set MODWERK_OT_TWIN to its folder, or pass --twin DIR |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A02: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket $SHARE`<br>`node scripts/octatrack-part-state.mjs read --socket $SHARE --out $OUT/part-start.json --programs 0-3`<br>`node scripts/device.mjs do inventory --socket $SHARE` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share $SHARE --testing-entry $OUT/device-test.md $PACKAGE` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A02: back on A02 from A04, Part 1 on A02 reloaded, mutes back to none, T2 focused again; working = saved | `node scripts/device.mjs test $PACKAGE --seconds 420 --socket $SHARE`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log $OUT/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket $SHARE --start $OUT/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share $SHARE --out $OUT/price.json --scene 'A02, Part 1, stopped' --curve T1,T3,T6,T7 --pick-pattern 2 --measure-pattern 1 $PACKAGE` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A02: back on A02 from A01, T2 focused again; working = saved | `node scripts/device.mjs do inventory --socket $SHARE`<br>`node scripts/octatrack-part-state.mjs restore --socket $SHARE --start $OUT/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | Panel and slot checks passed on the same package in the preceding run. No USB audio input for a dropout recording. | | See below |
| 12 | Submitter's own stage | unit | Listening passed on T2 FX2. | | Author listening test below |

Local paths are shown as $PACKAGE, $OUT and $SHARE. Log names refer to the private procedure output.

#### Edge cases

| Case | Risk | Test | Result |
| --- | --- | --- | --- |
| Beat boundary | Abrupt gain change | Host renders at 120, 180 and 240 BPM and MKII listening on A01 | First beat block silent at full depth. Author reported no clicks. |
| Edit inside HOLD | Gain skips the ramp | Step AMT and HOLD at a fixed phase | Bounded sample changes in the DSP host. MKII control and preview checks passed. |
| Slot and timing changes | Wrong track or grid after enabling mid-play | Add FX2 on T2 with FX1 dry, edit all three rates and return FX1 to stock | Both slots ran together. FX2 kept running. Step-six entry and short-master swing passed on the host. |
| Multiple instances | Lost slots or missed frames | Eight FX2 inserts on A02, then admission checks on A02 and A01 | All eight placed. Neither admission check dropped a track or stalled. |
| Transport and Part changes | Stale state | Twelve Part switches and 2400 MIDI operations | All switches passed. 757 pattern changes. Original Part, mutes and focus restored. |
| Rollback | Unexpected change to the saved set | End the RAM test and return to the original base | Twelve modules and the original set digest matched. Power cycling with 0.5.0 installed was not tested. |

### Measurements

Clean revision `30c5fc79db30`, same SHA-256 as above, file `duck.mwrm`. Rebuilt with build.py and compared byte for byte with the panel test package. The captured screens came from that panel run. MKII, OS 1.40C, Modwerk 0.8.13 development twin 9c07f49a, Part 1, 120 BPM. Use test:procedure with the package path, pick pattern 2, measure pattern 1, soak programs 0–3 and PC and AUTO channels 11. Software, cross-compatibility and cost model passed. No emulator.

- Steps 6–10 passed. The empty pattern admitted eight FX2 inserts, CPU 37.7%, DSP peaks 37.8% and 46.7%. All 12 Part transitions passed.
- Seed 243497179, 2400 MIDI operations in 122 seconds, 757 pattern changes. The test restored the mutes, T2 focus and Part 1 on A02.
- The [single-slot measurement](evidence/cpu-price.json) found a 0.6 point mean increase and a 2.7 point peak increase in use. The [instance curve](evidence/frame-cost.json) on T1, T3, T6 and T7 measured increases of 4.0, 5.0, 5.1 and 5.7 points on A01. Admission on A02 and A01 peaked at 32.3% and 71.5% with no drops or stalls. No deliberate DSP FULL or 85% boundary test.
- The timed test rolled back. Returning to the original base restored all twelve entries with the original set digest and no refusals. Persistence with this version remains untested. No project save or flash.

### Memory and stack

The relocatable package reserves image bytes 0–4435 inclusive (ColdFire code, data, tables, static timing and panel state, padding and embedded DSP payload), no BSS. Each DSP uses logical P offsets 0–224 once and X offsets 0–5 per slot, packed at three bytes per word. Physical addresses depend on the loader. No separate Y state, delay buffers, scratch arrays or heap. The insert reuses the base stereo blocks, clock lane and LCD buffer.

With generate.py flags plus -fstack-usage, duck_draw → label → glyph → dot uses 84 + 48 + 28 + 4 bytes, plus four 4-byte return addresses, or 180. duck_turn uses 4 plus return and runs separately. duck_fill → swing_delay uses 68 + 8 plus two returns, or 84. Charge 264 for overlapping display and interrupt paths on the existing stack. Stock callees and dispatch frames belong to the base. Hardware stack canaries were not measured. The total is 4436 + 2 × 675 + 264 + 16 × 18 = 6338 bytes. DSP guard results are in the performance record.

## MKII development run, 2026-12-29

OS 1.40C, Modwerk 0.8.13 development twin 9c07f49a, revision e37997f9c59d with local TESTING.md notes. The package above ran in RAM. Steps 6–10 passed. This run used the filename duck5.mwrm, so the cost report identified the file as duck5. Exclude it from automated release pricing.

| Case | Observation |
| --- | --- |
| Simultaneous inserts | All eight FX2 picks ran on empty A02. CPU 37.7%, DSP peaks 37.8% and 46.7%. All 12 Part transitions passed. |
| MIDI stress | 2400 operations in 122 seconds with 754 pattern changes across A01–A04. Passed. |
| T2 on A01 | A sustained Rhodes sample on T2 and kick on T5. FX1 and FX2 admitted in 118 and 117 ms in the panel test. Added FX2 during playback with FX1 dry. Both slots read handle 9. Returning FX1 to stock left FX2 active. |
| Controls | Changed all four controls while playing. Saw all divisions, a flat dry graph at AMT 0, full cut at AMT and HOLD 100, zero times dry, overlapping release and fade, and the regular page after timeout. The final FX2 screenshots show the solo insert. |
| Restore | Stopped on A02. All four Part pairs matched their initial hashes. Timed rollback restored the empty development inventory. The original base, twelve live modules and set digest matched the pre-boot snapshot. |
| Limits | The tester confirmed headphone output on A01. The separate listening test below covers clicks. Scene recall, project persistence and restart with this version remain untested. No Octatrack audio input was available on the host for MAIN/CUE dropout measurement. Short-master swing was tested on the host only. |

## Author listening test, 2026-12-29

On the same MKII development twin, with the same 3ee561d85568 package, the author listened on A01 with Rhodes on T2 FX2 and kick on T5. The starting settings were AMT 100, HOLD 25, REL 60 and RATE 1/4. The author liked the result and reported no more clicks. This is a listening report for this setup. No MAIN/CUE recording was made. The RAM test was stopped at the author's request. No crash, stall, freeze or skipped track was logged. All four Part pairs matched before and after the test. The original base and all twelve modules were verified after rollback.

## Earlier hardware coverage

The earlier 0.4.0 package was heard on MKII T2 FX2 on a 0.8.13 development boot. A later installation on 0.8.13 with eleven other modules survived a power cycle. All twelve saved and active entries matched the intended set with no loader refusals. The installation evidence refers only to that build.

# DUCK 0.4.0-experimental

## Fade before the beat, 2026-12-29

USB package SHA-256 `345575da150374d17264378cfe082e21080c6489dd6f060251b97197be6f79e9`. The DSP now uses 216 words and six state words. Peak 42.6 executed instructions per sample in the dual-core split test including the fade. Draft checks, cost model, assembly regeneration and sanitized preview tests passed.

- The previous version's abrupt boundary prompted a fade over 95–99% of the cycle. Test with AMT 100, HOLD 25, REL 60, RATE 1/4 on a sustained sound.
- Synthetic eighth-note timing at 120, 180 and 240 BPM gave 45, 918 and 5088 counts respectively immediately before the downbeat with a 4,000,000-count input. The first block on the beat was all zeros in each case.
- All three rates passed with both completed and overlapping releases. Zero times pass dry. Split offsets 1, 5 and 15 matched unsplit processing. A cold start and an unanticipated rate change have no previous fade. This test does not establish click-free playback.
- No release qualification, saved install or FX1 hardware run on this build.

A RAM-booted 0.8.13 MKII reported DUCK active on T2 FX2 with 216 DSP words. The screen at AMT 100, HOLD 25, REL 60 showed the taper at the right edge. The earlier HOLD build was heard to click. The developer responded positively to the fade build. This is not a measurement of transients.

# DUCK 0.3.0-experimental

## HOLD, 2026-12-29

USB package SHA-256 `ae04502a2fbe002201624fd5365c85487cc3599c1f36ccfc88c5e3ebd8aeb719`. The DSP now uses 179 program words and six state words. The draft software checks and modeled cost passed. The two-core split test peaked at 41.9 executed instructions per sample.

- Compared 15 HOLD/REL/rate combinations against a floating-point reference, including HOLD 0 and 100 and retrigger during recovery.
- With AMT 100 and HOLD 50, stereo noise yielded all zeros from sample one at the pulse, inside HOLD, immediately before release and at the next pulse.
- Checked the preview plateau, full-cycle hold and zero times under address and undefined behavior sanitizers. Generated assembly matched the C sources.
- Abrupt gain changes may click. Listening quality, persistence and release qualification are unverified on this build.

On a RAM-booted 0.8.13 MKII the live DSP map showed 179 words on T2 FX2. At AMT 100, HOLD 25 and REL 60 the display showed the vertical cut, flat bottom, rising S-curve and unity plateau. The stock page returned with HOLD on encoder B. No FX1 hardware run on this build.

# DUCK 0.2.0-experimental

## Envelope preview, 2026-12-29

USB package SHA-256 `b3f2d5ffb77aeff71f8a97884d78207bdd3a1036ef1620caf25cfb409cf0f257`. Generated assembly check, DSP host, synthetic clock, draft doctor and procedure software checks passed. The host panel test exercised all 10,201 ATK/REL pairs under address and undefined behavior sanitizers, including timer wrap, page changes and retrigger overlap.

On a stopped MKII running the 0.8.13 development base from RAM, the DSP map showed DUCK on T2 FX2. Captured the screen over USB.

| Case | Observation |
| --- | --- |
| Turn A, B and C | Highlight moved to the active value. The curve followed depth, attack and recovery. |
| ATK 35, REL 85 | Partial reduction at both ends of the cycle. |
| ATK 0, REL 0 | Flat line at unity. |
| Leave the controls alone | Visible at 1.2 s, stock page at 1.65 s. |
| Turn D or select SRC | Stock page visible within 150 ms. |

The 80-second test rolled back automatically with no logged crash, stall, freeze or skipped track. The Part clipboard restored the original assignment. All four working and saved Parts matched their initial hashes. No flash, project save or module install. This was a targeted display test. No FX1 hardware capture, playback, listening test, emulator run, soak or release qualification on this build.

# DUCK 0.1.0-experimental

## Local tests

Run verify.py with the repository's DSP host, assembler, disassembler and a C compiler. No firmware or project data enters these tests.

- host_test.c exercises seven speeds, 60–240 BPM, clock wrap, a tempo change, a seven-step loop, two slots sharing a frame, stop/restart and a swung edge.
- The assembled DSP ran against a synthetic phase stream. Fifteen rate and time combinations matched a floating-point reference within 27 counts on a 4,000,000-count input. Includes a recovery that crosses a beat.
- Dry at zero amount, stopped transport and absent stream. Full attenuation at AMT 100 with instant attack. Two state seeds and both cores. Splits at samples 1, 5 and 15 matched unsplit output under control changes.
- Peak observed in the two-core split test was 42.3 executed instructions per sample per core with one instance each. The design target is below 100. Euclid's TESTING.md reports 314.19 for split SPRING REV. No matched stock comparison yet.
- 196 DSP program words, seven X state words per slot, no Y buffer. One input halfword per frame per active lane. No stock patch sites.

## Pending

No physical playback or full-system emulator run. Not tested for listening quality, aliasing, DC, clipping, live changes of Part, external clock or actual USB timing. Measure frame cost and verify the exact package on both cores with stock effects, Analog BD and other inserts. Check locks, scenes, live speed and swing changes, dual inserts, transport, save and reload, replacement, removal and reboot on a disposable project before release.

## USB preflight

The local draft package (SHA-256 f96b1daa42e329751bf0ca76753b41a1bf07c2663254062ff2994b678ced8959) uses ABI 9 and declares the programs feature. The site validator read its stream record and calculated a pool extent of 3,744 bytes. Preparing DUCK alone against the published 0.8.13 identity succeeded locally. Against the connected MKII's 0.8.12 identity the same check returned “DUCK needs the latest Modwerk base.” The release base also refused the development state read. No trial, install, reboot or card write. The hardware, listening and restore stages remain open.

The DSP host also checked a live half-to-eighth RATE change during a dip. The next dip waited for the eighth boundary. AMT zero during that dip returned to exact dry.
