# Octatrack DSP updates: where the ten modules and base 0.8.11 stand

Written on the night of 22 December 2026 for picking the work up on another computer. The bench is an MKII on OS 1.40C with base 0.8.10 in flash.

Updated on 23 December 2026, 07:50.

## Start here

**The live base 0.8.10 can stop the audio by itself.** On a RAM build of it, the first frame made 100 µs late on purpose, then held to 190 µs as the base does, stopped the DSP (stall 67). The timing matches last night's stall 66. The fix has not been found yet. The candidate: hold the late frame until the next regular frame, so one frame is given up whole.

**The state of the unit.** Flash holds 0.8.10 and the owner's modules; it was never written. When this was written, the test build `02baf8f9` ran from RAM, stopped, with no stall. Switching the Octatrack off and on brings 0.8.10 back. Never save the project from a test build: the scenes live in memory only.

**The next step** is the comparison below, "Next runs for the held frame". It needs the test build. That exists on the Mac that made it; another computer has to build it first ("Rebuilding on another computer").

## What is live

Euclid 0.1.7, Mini Verb 0.3.0 and 0.3.1, and Tape Echo 0.2.0. The files on the site match the tested ones.

## What is not live, and why

| Work | Branch | State |
|---|---|---|
| Base 0.8.11, fixes only | `base/octatrack-0811-fixes` | **Do not release.** The DSP stalled on the unit (record 66). |
| Analog BD 0.1.8 | `q/analog-bd-voice` | On hold for stall 65. Its earlier removal fault was the base's and is fixed. |
| Amiga 0.3.2, FM Synth 0.1.8, CX OSC 0.2.0 | `q/fm-cx-dsp` | Work, but cost more CPU than the released versions. |
| Grain 0.2.1 | `q/fm-cx-dsp`, `q/grain-dsp` | Its DSP engine never switched on in the tested build. A fix is committed and has not run on a unit. |
| New admission rules and gauges | `q/admit-cpu` (contains `q/admit-dsp`) | Tip `1d79e7685`. Two reviews found faults, all repaired; the last repairs were not reviewed again. No unit run. |
| SYNTIZ, Ungemach | `q/syntiz-ungemach-dsp` | Need wider DSP slots in the base. |

FM Synth, CX OSC, Grain, SYNTIZ and Ungemach belong to other authors. They need the author's OK or the owner's waiver before a release.

## Base 0.8.11: what ran on the unit

Twin `dd9e97b7`, RAM only. Its release build is `e113e4aa`. The comparison is a 0.8.10 twin, `3351c9f0`.

| Check | Result |
|---|---|
| Remove Analog BD, Sidechain Compressor and Output Matrix after the packet number wrapped (core 0) | pass |
| All 80 compatible packages in one 30 s trial, playing | pass, no fault |
| Eight STATIC tracks with pitch and rate locks and four LFOs, no USB audio, 36 s | pass. Longest frame 110 to 116 %, no held frame. 0.8.10: 109 to 112 %, none held |
| The same while a computer records MAIN | **fail: DSP stall 66 after about 25 s.** 0.8.10 played 40 s with 5 held frames and no stall |
| PLAY while files load, slide trigs, paste and undo, Sidechain Compressor beside Mini Verb 0.3.1, the release image | not run: the unit was off USB |

**The cause of stall 66 is open.** Three frames before the stop, one frame entered 98.5 µs late and was held to 190 µs. 0.8.10 has the same hold. At first the gaps (554, 534, 364, 359 µs) looked like the new rule in [#3157](https://github.com/repeat98/modwerk/pull/3157), which gives a frame up when a second one in a row is late. The base's own lateness record in the saved memory shows that rule did not run: the next entry was on time. So **0.8.10 may be able to stall this way too**. Its 40 s and 5 held frames without a stall are too few to tell.

#3157 has never been shown to be safe on a unit, so the tip of `base/octatrack-0811-fixes` leaves it out. Whether it goes back in is the owner's decision. The build that stalled is one commit range earlier (`53c4510e4`).

| Build now on the branch | Identity | SHA-256 of the .bin |
|---|---|---|
| Release 0.8.11 without #3157, 5,880 bytes free | `54605a1b` | `7f15e0c837543d6eb01f308c507662eb91fcdc14df28a7a26d28f5ad1993d869` |
| Its twin | `147450b4` | `933b1b71ec702e88b53a9ee3490849c7ec08aa1a9802e1bc5418b44b6f7bebf7` |

None of these has run on a unit. The host checks pass, except eight tests in `scripts/coldfire-cases.test.mjs` that fail on `main` too on that Mac.

### The test for the held frame

Development builds have a new step, `stretch:US:1:TIMES` for one late entry and `stretch:US:2:TIMES` for two in a row. It checks after each that frames still run. **Any of these runs can stop the audio, and only a power cycle brings it back.** After a stall, read `stall` and save the memory before anything else.

While the pattern plays, about a minute each:

1. 0.8.10 plus this step (`bd2d9766`): `stretch:100:1:60`. A stall here means the live base has the fault.
2. 0.8.11 without #3157 (`147450b4`): the same.
3. 0.8.11 with #3157 (`639c7eb5`): the same.
4. `stretch:100:2:60` without #3157, then with it. Only this reaches the code of #3157.

**Run 1, 23 December, 07:13: stall 67 at the first forced entry.** 0.8.10 plus the step (`bd2d9766`), the eight-track pattern of the table above, no USB audio, no module. One entry was made 100 µs late and held to 190 µs. The last gaps were 550, 534, 362 and 361 µs; stall 66 had 554, 534, 364 and 359. So **the live base's hold can stop the DSP by itself**, without #3157. It does not always: 128 entries were held during that boot, with the transport stopped, and the DSP ran on. Runs 2 and 3 have the same single hold and were not run. The unit needs a power cycle after each stall. [Record and trace](2026-12-22-octatrack-dsp-handover/readings/stall-67.txt).

### Next runs for the held frame

Branch `q/late-hold-test` (`0ebad4e85`) is 0.8.11 without #3157, plus a development step, `late:US` (190 to 363), that moves the time a held entry is let go. 363 gives the late frame up whole and enters on the next frame's time. Release bases keep 190. The host tests of the hold pass (`sdk/tests/test_machine_events.py`, 23). It booted from RAM and played the pattern; **no forced late frame has run on it yet**.

From that checkout, with `serve --share /tmp/modwerk-share.sock` running and the unit held (`npm run unit -- hold --for 60m`):

1. `boot.sh DIR`. It waits 27 s more, because the base holds the panel for 25 s after a RAM boot and drops every key.
2. `scene.sh`, `scene2.py`, `lfo.sh`: the full pattern, in memory only. The sample list must show a loop on all eight tracks.
3. Start the pattern, then `hold.sh TAG US STEP`, one at a time. After a stall it saves the records by itself; also save the memory (`mem:0x40f90000:32768`, `0x411b0000`, `0x411b8000`) before the power cycle, and never commit those dumps.

| Run | Command | What it tells |
|---|---|---|
| 1 | `hold.sh t363 363 stretch:100:1:60` | The candidate: a whole frame given up |
| 2 | `t330 330`, then `t290 290`, `t240 240`, same step | Whether a shorter hold is enough |
| 3 | `hold.sh t363x2 363 stretch:100:2:60` | Two late frames in a row |
| 4 | Run 1 again while a computer records MAIN (`takes.sh`) | The scene of stall 66 |
| 5 | `hold.sh t190 190 stretch:100:1:60`, **last** | The control: today's rule must stall again. If it does not, run 1 proves little |

Forced entries were 100 µs late. Repeat the winner at 85, 140 and 180 µs. Before a release it also needs an entry past 190 µs, which no hold covers today: upstream holds entries of 190 to 330 µs until 330 after two of them stalled (octabam's FRAME GUARD by Sam Banks). Listen for the click: a given-up frame is a skipped one, as today.

A clean minute is not proof of safety. The hold ends at 190 µs, and the trace puts the held entry before stall 66 at 200 µs. Upstream logs have entries at 205 and 209 µs that also stalled, so the target itself may be too close.

The twins exist only on the computer that built them, under `~/.cache/modwerk-local/ot/` in `q-stall-ab`, `q-base11b` and `q-hold`.

Stall 65, in the afternoon with Analog BD 0.1.8, does not fit: its last 128 frames were all on time. Its cause is unknown. Every base built that day contains #3157.

A pattern this full skips single blocks while a computer records over USB, on 0.8.10 as well.

## The synths cost more than before

Mean time in the frame interrupt, one machine on T5 with a sample, of 363 µs:

| Machine | Released | New |
|---|---:|---:|
| FM Synth | 134.5 | 201.9 |
| CX OSC | 152.5 | 214.9 |
| Amiga | 157 | 222 |
| Grain | 147 | 150 (DSP engine off) |

The base's check around each DSP write (Begin and End) took 3,436 instructions and 272 cold cache lines per track and frame. The version now on `q/fm-cx-dsp` (`ba826fffa`) keeps every check at 1,281 instructions and 193 lines. It has not run on a unit.

Instructions and cold cache lines per frame for one track, from the emulator:

| Machine | Released | Tested on the unit | Now |
|---|---:|---:|---:|
| FM Synth, 1 voice | 1,081 / 131 | 4,144 / 457 | 1,989 / 378 |
| FM Synth, 4 voices | 2,855 / 181 | 4,620 / 495 | 2,465 / 416 |
| CX OSC, sine | 1,942 / 66 | 3,705 / 347 | 1,550 / 266 |
| CX OSC, heaviest sound | 4,256 / 104 | 3,705 / 347 | 1,550 / 266 |
| Amiga, default | 1,012 / 118 | 4,094 / 384 | 1,939 / 305 |
| Amiga, +12, SRR 16 | 4,654 / 191 | 4,239 / 414 | 2,084 / 335 |
| Grain, 1 mono grain | 1,276 / 158 | DSP engine off | 1,872 / 335 |
| Grain, 6 mono grains | 5,401 / 204 | DSP engine off | 3,675 / 377 |
| Grain, 6 stereo grains | 5,170 / 240 | DSP engine off | 5,658 / 523 |

Every new version still touches far more cold lines than the released one. If those decide the time, **none of them beats its released version**, not even at heavy settings. The forecast for FM Synth is 154 to 184 µs, against 134.5 released. One unit reading decides it. Saving much more means checking the slot's owner only when the ledger changes (about 640 instructions and 50 lines a frame), which is a safety decision for the owner.

Grain's engine never switched on because the base accepted only ids below 128 in every command, and Grain's feature bit is 128. That is fixed, with a test. CX OSC 0.2.0 still fails the rule that a module costs nothing at rest.

## Next, in this order

1. Finish the comparison for the held frame, then put the winner into the base. This comes before everything else, because the live base has the fault. #3157 changes only the second held frame in a row, so decide on it after run 3.
2. Rebuild 0.8.11 with it and run the rows marked "not run" above before a release.
3. Look for stall 65, last in a session: a stall needs a power cycle.
4. Measure FM Synth, CX OSC and Amiga again with the leaner check on `q/fm-cx-dsp`, with the scene and `scripts/lease.py` as before (`mw_frame_busy` is at `0x40f95bbe`, `mw_frame_count` at `0x40f95bba` in that twin). For Grain, first check that its slot reaches state 6. Release one only if it costs less than the live version.
5. Do the 16 [admission runs](2026-12-22-octatrack-dsp-handover/admission-unit-runs.md) in their order. Analog BD comes last because of stall 65. The file also lists which effects gain or lose tracks, for the owner to see before a release.

The admission branch still contains #3157, and was built before the leaner check and the Grain fix on `q/fm-cx-dsp`. Settle the held frame first, then bring both over and rebuild.

Known limits of the new rules: a heavier step that first comes after equally wide lighter ones, more than four seconds in, still runs over once. A machine that cannot fit the heaviest step of a long pattern stays silent for most of it.

## Rebuilding on another computer

Test builds, firmware and memory dumps are not in Git. You need Node 24, `npm ci`, your own copy of the stock OS 1.40C `.bin` (SHA-256 `34695b606eb0…`), `npm run upstream:tools`, and a clone of `https://github.com/irpina/elekloader` at `3b31ef3c0` in `~/.cache/modwerk-upstream/elekloader`.

1. `git worktree add ../q-hold q/late-hold-test`, and `npm ci` there.
2. Make a folder for the build. Copy `scripts/env-hold.sh` (as `env.sh`), `twin-hold.sh` (as `twin.sh`) and `recapture.py` into it. In `env.sh`, set `W` (the checkout), `R` (the build folder), `STOCK`, `KIT` and `ELEKLOADER_DSP_ASM`. Correct the path in the first line of `twin.sh`.
3. `twin.sh` ends by listing the release build, so put a `release` folder with a release build of `base/octatrack-0811-fixes` there, or drop those lines.
4. Run `zsh twin.sh`, a few minutes. The result should be base `02baf8f97848d1db`, image SHA-256 `30b6fe194c3e2460…`, 849,580 bytes. Another identity means another source or compiler.
5. In the test scripts, set `$SCRATCH` and `$HOME` paths. `parthash.mjs` imports `scripts/octatrack-part-state.mjs` from a checkout.

Hosting a new base needs the owner's Cloudflare login on that computer ([hosted bases](../HOSTED_BASES.md)).

[Readings](2026-12-22-octatrack-dsp-handover/readings) and [scripts](2026-12-22-octatrack-dsp-handover/scripts) are beside this file. The scripts never save the Part. They are one-off tools: some addresses fit one build only. `$SCRATCH` and `$HOME` stand for local folders. The [admission plan](2026-12-22-octatrack-dsp-handover/admission-plan.md) and its [critique](2026-12-22-octatrack-dsp-handover/admission-critic.md) came before the repairs. The [unit runs it still needs](2026-12-22-octatrack-dsp-handover/admission-unit-runs.md) have pass and fail numbers.

`stats cpu` is the mean load, not the longest frame. The render readings in `sustain.jsonl` and everything in `lease.jsonl` had a sample playing.
