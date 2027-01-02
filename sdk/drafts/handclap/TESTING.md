# HANDCLAP 0.1.0-experimental

## Initial loader check, 27 December 2026

Octatrack MKII, OS 1.40C, temporary development base 618011e04bb50ad5b51bc45d7886f5d744b644bdb90c67b426abd29031818aa0 built from upstream 218889cf6. Package SHA-256 `a40fc13f3cd74ee90b9444381fd01603533dccf8d2e8efaa792c157ee5f523c4`. The C loader reported 35,560 bytes of code and data, 540 bytes BSS, 59 relocations, three hooks and no stock-code sites.

The five-second timed USB test reported active each second, zero USB refusals and no crash, stall, freeze or skipped track logged during transfer. It rolled back to the empty development set. No installation, playback or Part edit. Preflight found a changed Part and there was no dedicated test bank.

## Software

The draft doctor, compatibility check, package identification and cycle scan passed. The cycle scan does not measure this machine's CPU use. Run `python3 -B test_playback.py` beside build.py for all eight track indices, repeatable retriggers, split frame equivalence, output bounds, controls and extremes. Run `python3 -B verify.py` for the separate sound design reference.

## Playback on MKII, OS 1.40C, 27 December 2026

Same package and development base as above. MODTEST, bank A, Part 1, 120 BPM. Logs and audio stayed local. All module trials were temporary.

### Test procedure: handclap 0.1.0-experimental, 2026-12-27

Build: revision `fea0a5b2749f`, package `handclap.mwrm` SHA-256 `a40fc13f3cd74ee90b9444381fd01603533dccf8d2e8efaa792c157ee5f523c4`. `npm run test:procedure -- handclap --package handclap.mwrm --scene 'MODTEST A01 Part 1' --pick-pattern 2 --measure-pattern 1 --price-tracks T1,T3,T6,T7 --out run1`, 658 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft handclap` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: no adapted ot_emu: build it once (scripts/octatrack-emulator/README.md) and set MODWERK_OT_EMU to it, or pass --emulator OT_EMU; no development twin: build one outside Git (docs/OCTATRACK_DRIVING.md, the first paragraph) and set MODWERK_OT_TWIN to its folder, or pass --twin DIR |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out run1/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry run1/device-test.md handclap.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A02, Part 1 on A01 reloaded, mutes back to none, T5 focused again; working = saved | `node scripts/device.mjs test handclap.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --log run1/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start run1/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out run1/price.json --scene 'MODTEST A01 Part 1' --curve T1,T3,T6,T7 --pick-pattern 2 --measure-pattern 1 handclap.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: Part 1 on A01 reloaded, T5 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start run1/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | partial, see below |  |  |
| 12 | Submitter's own stage | unit | pending |  |  |


### Readings

- T1 and T5 separately peaked at 5.3% and 14.8% of a frame. Repeated auditions added 1.7 and 1.8 percentage points over quiet. Two simultaneous assignments succeeded, then T3 showed CPU FULL at the default 12% reservation per instance. T4–T8 were also refused in that run.
- With the test allowance temporarily raised, peak frame use for zero through four instances was 70.1%, 77.3%, 78.7%, 81.9% and 81.9%. Back at 45% allowance, a single T1 instance passed on A02 and A01 with zero skips and stalls. Four instances under normal settings are unverified.
- The MIDI stress run (seed 1410887240) completed 2,400 operations with 726 pattern changes and no reported failure. The USB refusal counter rose during polling. The timed transfer verdict logged no crash, stall, freeze or skipped track.
- With USB Audio 0.4.3 in the temporary set, T1 playing the edited clap on A01 averaged 36.2% of a frame against 30.5% for STATIC in separate six-second windows without recording. Recording 20 USB channels during pattern playback peaked at 96.6%, with no skipped render or waited entry observed in that window. The trial logged a CPU meter warning. Repeat under load before setting a release price.

### Panel and edge cases

| Case | Observation |
| --- | --- |
| Selection | The double-tap track chooser listed HANDCLAP and YES selected it. SRC SETUP also selected it on T1 and T5. Both pages displayed the six planned controls. Encoder sweeps and an edited patch were exercised, without isolating every control by ear. |
| Repeat and retrigger | USB captured five manual hits including a closer pair. With FIXD on, four aligned T1 attacks differed by at most 4.77e-7 full scale over their first half second. |
| Routing and mute | A01 T1 onsets were 22,050 samples apart at 44.1 kHz. FUNC + T1 removed T1 from MAIN while T2 and T5 continued, then restored it. The pre-level stem continued. CUE + T1 sent both test hits to CUE and the cue bit was cleared afterward. No sustained loop was available for a conclusive click test. |
| Part changes | All 12 automated Part changes ran their own effects. Reload returned A01 Part 1 to its original saved digest, T5 focused and no mutes. |
| Removal and reconnect | Both timed sets rolled back. The USB Audio function reconnected. Returned to release base 0.8.12, normal generation 0, with all 36 inventory entries identical. |
| Pending | No permanent install, missing-machine project, project reload, power cycle, forced USB interruption, pool exhaustion or rollback with a page open. SETUP persistence is absent. Locks, scenes, LFO response, fast sequencer retrigs, MKI and player listening remain unqualified. |

## Player feedback, 27 December 2026

During the temporary MKII trial of 0.1.0 package `a40fc13f3cd7` on base 0.8.12 alongside 36 existing modules, jason-timm reported “Sounds good to me”. Timing, individual controls and persistence were not rated. The trial rolled back.

## 0.1.1-experimental on MKII OS 1.40C, 28 December 2026

Revision `43957ab889b3`, package SHA-256 `038b5473f89dcfcdc02a676f1947eef090d41566ab8f5bc69cd264135c228bac`. Temporary development base `618011e04bb50ad5`, MODTEST A01. Draft doctor, build identification, cost model and hardware steps 6–10 passed. No emulator rehearsal. Partial manual pass. Player evaluation of this build pending.

| Case | Observation |
| --- | --- |
| Part save and reload | On T1 Part 2, saved PITC, RES, RAND, AIR, TAIL and FIXD at 72, 45, 52, 85, 96 and 1. Changed them to 40, 85, 21, 34, 50 and 0. Only the working copy changed. RELOAD restored the entire saved Part byte for byte. Switching to Part 3 and back retained all six. |
| Repeat after recall | With USB Audio 0.4.3, two aligned FIXD hits on T1 differed by at most 9.54e-7 full scale over the first 22,050 samples at 44.1 kHz. |
| Load | On A01 with USB Audio idle, six-second playback means were 36.2% for the edited four-strike sound and 30.5% for STATIC. The 5.7 point difference was unchanged from 0.1.0. Automated T1 and T5 render peaks were 6.2% and 9.7%. Repeated hits added 2.0 points each over quiet. No consistent CPU saving measured. |
| Multiple tracks | Two picks succeeded, T3–T8 were refused. With the test allowance raised, adding T1, T3, T6 and T7 increased peak frame use by 4.8, 9.2, 13.1 and 13.1 points cumulatively. The procedure returned the allowance to 45%. Keep the reservation pending further measurements. |
| Stress | Seed 1117086935 completed 2,400 operations including 725 pattern changes. USB refusals rose during polling. The soak reported no failure. |
| Restore | Restored Part 2 from its verified identical Part 3 duplicate. Parts 1–3 working and saved digests matched their starting values before reboot. The timed set rolled back. Release 0.8.12 returned with all 36 inventory entries identical. Release mode does not expose Part memory for a second check. |
| Untested | Project save and reload, power cycle, missing machine, permanent install, MKI, per-track recall beyond T1, loaded recording stress and player listening on this build. |

### MKII power cycle on release base 0.8.12, 28 December 2026

Installed the same 0.1.1 package `038b5473f89d` alongside the 37 modules present at the start of this separate test. Before and after the physical power cycle, USB reported HANDCLAP in Part 1 on T1 and T2, 38 live and saved modules and nothing missing.

Jason reported saving HCTEST with different sounds on T1 and T2. After startup he confirmed all six SRC and six SRC SETUP settings on each track survived and both tracks sounded the same. The release base exposes the assignments over USB. Knob values and listening results are player observations. An explicit project RELOAD was not tested in this run.

After Jason switched to MODTEST A01, USB showed HANDCLAP free for removal. Removal saved successfully. All 37 original inventory entries matched byte for byte, with 37 saved, 37 live and nothing missing.

## 0.1.2-experimental playback candidate, 28 December 2026

Revision `8386a9751`, package SHA-256 `88412c968ded377d1ad9c247db460234e8de0a9285395f94a9f42bf22201fe0f`. Rebuilding 0.1.1 first reproduced the MKII-tested package hash. Draft doctor, package identification and cycle scan passed. No emulator run.

- Compared the new gain operation with signed division for 256 texture byte values at all 31,001 gains. Both output channels matched. Tested phase wrap, stereo writes and silent buffer bounds for spans of 0–16 samples.
- The four host reference patches matched byte for byte. A separate host comparison with 0.1.1 across 200,000 variable-length calls on eight tracks with changing controls and retriggers produced identical 13,598,112-byte stereo buffers.
- ColdFire assembly has no sample-sign branches in the copy loop. The copy function saves six registers instead of ten. The silent loop clears eight output words per iteration. Code and data shrank from 36,460 to 36,216 bytes. These observations do not measure CPU time. The admission reservation is unchanged.

### MKII OS 1.40C, MODTEST A01, temporary base 618011e04bb50ad5

The same 0.1.2 package passed procedure steps 6–10 at revision a57a12b29. Manual comparison with USB Audio 0.4.3 followed. The CPU figures below are observations from one run per build.

| Case | 0.1.1 | 0.1.2 |
| --- | --- | --- |
| T1 and T5 render peaks, % of frame | 6.2 / 9.7 | 5.7 / 9.5 |
| T1 and T5 mean increase from quiet to repeated hits, percentage points | 2.0 / 2.0 | 1.6 / 1.5 |
| Peak increases for 1–4 picks on T1, T3, T6, T7 with raised allowance, percentage points | 4.8 / 9.2 / 13.1 / 13.1 | 4.5 / 8.9 / 11.1 / 11.7 |
| Six-second frame mean, four strikes vs STATIC, USB Audio idle | 36.2% vs 30.5% | 35.9% vs 30.5% |

- The edited four-strike Part digest matched the earlier test. No skips or waited entries in the two manual windows. With the normal budget, two assignments succeeded and the third was refused. No increase in supported track count claimed.
- Stress seed 290083039 passed 2,400 operations including 724 pattern changes.
- Compared two T1 FIXD hits against the first 0.1.1 capture with identical controls. The first 22,050 aligned samples at 44.1 kHz differed by at most 1.08e-6 full scale. USB captures were close, not bit-identical.
- Restored A01 Part 1 to its original digest, rolled back the timed set and returned to release 0.8.12 with all 37 inventory entries identical. No installation or project save. MKI, project persistence and power cycling were not tested on 0.1.2. See the subsequent listening trial below.

### Player listening, 28 December 2026

Jason reported “HANDCLAP 0.1.2 sounds the same to me” during the temporary MKII trial of package `88412c968ded` on release base 0.8.12 alongside 37 modules. The trial logged CPU at or above 90% for one second, with no fault logged. The CPU warning occurred with transport stopped, no HANDCLAP signature in the track snapshot and recent project-menu keys. The main CPU read 99.3% while DSP loads were 32.8% and 41.9%. No skipped renders were reported. Project loading is a likely explanation, but the snapshot does not identify the exact cause or measure the total duration. After Jason returned to MODTEST and stopped playback, rollback completed. The 37 live inventory entries matched the starting record byte for byte, with 37 saved and nothing missing.

## 0.1.2 on the merged Octatrack development base, MKII OS 1.40C, 29 December 2026

Focused RAM trial on `base/octatrack-next` revision `7f99423d821d` after PRs #3266 and #3263 merged. This covers HANDCLAP and project loading. Full base qualification and physical power cycling remain open.

- Development base 9033676518a812d9, image SHA-256 `4b4ae33ab7242a5cc41cf2f0b7604821bbbf78696143e341895e59435beaa2a3`.
- Return base 0.8.12, 369c74e1b37b6c3e, image SHA-256 `ea5809f49e86e376071a56629441cce211c7438a9cf4da260d8abd6db8985b7f`.
- Package SHA-256 `88412c968ded377d1ad9c247db460234e8de0a9285395f94a9f42bf22201fe0f`.

Procedure steps 6–10 passed on MODTEST A01 Part 1. Playback on T1 and T5 separately peaked at 5.5% and 9.0% of a frame. Triggered means exceeded quiet by 1.4 and 1.5 percentage points. The frame limit refused T3–T8 after two assignments. The diagnostic counters showed six frame-limit refusals and none from the Part budget. Under a temporarily raised allowance the cumulative peak increases for one to four instances were 6.3, 11.0, 12.4 and 13.7 points. The procedure returned to 45%. MIDI stress seed 799109247 passed 2,400 operations with 707 pattern changes.

The player loaded HCTEST without modules. MISSING identified HANDCLAP. The T1 and T2 HC v1 signatures, distinct SRC and SRC SETUP settings and Part digests matched the previous isolated test. Loading HANDCLAP cleared MISSING with no change to the Part digests or controls. The working Part contained the sounds. The saved Part held FLEX defaults. Do not infer saved Part recall from this trial. A 99.4% main CPU reading occurred while stopped around project change. The timed transfer logged no fault.

The player returned to MODTEST. The working and saved Part 1 digests matched the start before rollback. The release base restored all 37 modules with no refusals and the inventory matched byte for byte including handles. No flash, installation or project save. The procedure saved the clean MODTEST test Part once for reload.

## CPU reservation, 29 December 2026

Octatrack MKII, OS 1.40C, RAM development base 9033676518a812d9 from 7f99423d821d. Only HANDCLAP 0.1.2-experimental was loaded. On MODTEST A01 Part 1 at 120 BPM, T1 played the existing trigs first with HANDCLAP and then STATIC. No pattern edits. Four strikes, maximum decay, SRC [116, 3, 110, 114, 32, 127], SETUP [72, 45, 52, 85, 96, 1].

Using the shared device link, read guard before and after 6 s stopped, then PLAY, wait 2.5 s, reset guard and read three consecutive 6 s windows before STOP. Frame interrupt means in percent follow. The stopped windows were taken before each playback and are excluded from pricing.

| T1 | Stopped | Play 1 | Play 2 | Play 3 | Highest playback frame after warm-up |
| --- | ---: | ---: | ---: | ---: | ---: |
| HANDCLAP | 19.2 | 35.1 | 35.1 | 35.0 | 80.6 |
| STATIC | 24.1 | 29.6 | 29.6 | 29.6 | 70.2 |

No skips or late waits. The mean difference of 5.47 percentage points rounds up to 6% per track. The separate peak guard still applies. Part reload returned the working and saved Part to b54a5a264fc98578.

The measurement used package 88412c968ded377d1ad9c247db460234e8de0a9285395f94a9f42bf22201fe0f. The priced package 499ddcac89c1a621f4d5c5225dab73b9de73f83827d5854b062ed0bff1328249 differs only at byte 3018 (one-based), the descriptor reservation from 0 to 6. Host playback checks passed on all eight track indices, including retriggers and split frames.

### Priced build on the MKII

The test runner and RAM base were from 7f99423d821d. The runner received the separate priced package above from the module branch. All five unit steps (6–10) passed in the 657 s procedure. The emulator, crash test and a new listening trial were not run.

- Separate T1 and T5 auditions peaked at 5.6% and 9.1% render cost. Repeated auditions raised mean frame use from 27.4 to 28.8% and 27.8 to 29.3% respectively.
- With normal limits, T1–T5 were accepted together (previously two tracks on this scene), T6–T8 refused. With five selected the CPU read 47.6%. All 12 Part switches passed. Boot 65 incidents 2127–2128 at +320 s identify a stopped T6 pick. The projected frame reserve reached 113% against 110%, including 8.5 points for the pick. The Part budget recorded zero refusals. This warning does not establish a playback dropout.
- 2,400 operations in 122 s including 731 pattern changes passed. Highest sampled CPU in the soak was 58.2%.
- For the curve only, the procedure raised the Part allowance to 400% and returned it to 45%. Adding T1, T3, T6 and T7 raised the longest frame by 5.2, 9.3, 13.0 and 13.4 points cumulatively. See evidence/frame-cost.json. The five-track admission result predates application of this curve and is specific to MODTEST.
- A01 Part 1 matched its starting digest after rollback. The release base 369c74e1b37b6c3e returned with an identical inventory, 37 of 37 live, nothing missing. No project save or persistent installation.

Still unmeasured for this package are worst-case cycles per event, paired stock and module CF METER captures under the same load and a counted wire-rate MIDI flood with stop and Part changes. The audition peaks and pattern soak do not establish those results.
