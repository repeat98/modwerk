# Quick Fill Trig Condition testing

Host gate, emulator runs, two agent-driven unit runs (QF01, QF02) and the test procedure. Emulator results are not hardware evidence.

## Host gate (verify.py)

`python3 -B verify.py`: 41 checks, all pass (3 Dec 2026). `quick_fill.c` is compiled for the host against a model of the stock memory it reads and the stock routines it calls: the FILL, NOT FILL, none cycle and the step from any other condition, the other trig-word bits kept, the battery copy, edited flags and keep tail written, the stock calls in order, several held trigs, a mask bit whose key is up, the page base, a MIDI track, every case where PAGE must stay stock's (edit states 1 to 3, LEFT not routed to MICRO TIMING), the release taken once and never after a press stock took, no other key taken, a garbage state, and that `quick_fill_core.s` is what `quick_fill.c` generates.

## Emulator (ot_emu, not hardware)

- **Emulator:** Modwerk's adapted `ot_emu` (`scripts/octatrack-emulator/build.py`, octabam `f7d72906`), MKII panel, paced to the wall clock, a card staged from octabam's template project.
- **Base and package:** development twin of base `d98e1b35`; package `c44725aa` (924 B, 2 relocations, 1 hook, `npm run module:dev -- --build-only`) as a USB trial with `scripts/device.mjs try --emulator`. The trial stayed running through every run, no refusal.
- **The gesture:** GRID RECORDING, trigs on steps 1, 2 and 5 of track 3. TRIG 1 + PAGE: condition 1 (Fill), MICRO TIMING open; PAGE again with MICRO TIMING open: 2 (NOT Fill); after letting go and again: 0. TRIG 2 + TRIG 5 + PAGE: both Fill. The trigs stayed placed after each release. With the sequencer playing, TRIG 5 + PAGE three times: the screen showed `TRIG CONDITION (LEV).... Fill`, then the overlined NOT Fill, and the condition ended at 0.
- **MIDI:** MIDI mode, track 1, TRIG 2 + PAGE: the MIDI trig word took Fill, MICRO TIMING opened.
- **Stock flows, against the same run without the package** (hits of stock's PAGE handler 0x4004ffc4, its grid page change 0x40048890 and MICRO TIMING open/refresh): PAGE alone, FUNC + PAGE, TRIG + DOWN + PAGE and TRIG + LEFT matched stock; TRIG + PAGE ran no PAGE handler with the module (stock: a page change). With GRID RECORDING off, TRIG + PAGE left the conditions alone.

## Code review

An independent review (3 Dec 2026) checked every address, offset and stock call against the 1.40C disassembly and found no crash or data-corruption risk. Its two findings are fixed: PAGE is now taken only in edit state 0 (stock's TRIG + LEFT opens nothing in GRID RECORDING's other edit tabs, where its held-trig mask goes stale), and a PAGE press stock takes clears a release left pending by a lost one. It also now requires LEFT to reach stock's trig-held MICRO TIMING handler, or MICRO TIMING to be open. The emulator runs above were repeated on the fixed build with the same results.

## On the unit (QF01, 3 Dec 2026)

- **Unit and build:** the author's MKII, OS 1.40C, flashed base `d98e1b35`; RAM-booted development twin `ad5835d6` (`build_core.py --dev` with the beta flags, from origin/main `7df5d34e1`); package `c44725aa` as one 115 s USB trial (`npm run device -- try`, rolled back). Driven by the agent over the development link (`device-send.py`), state read from RAM. The twin was booted back to the flashed base afterwards; its 16 kept modules came back.
- **Scene:** bank C, pattern C02 (empty), Part 1, track 7 (FLEX), stopped, GRID RECORDING; trigs placed on steps 1, 5 and 9.
- **The gesture:** TRIG 1 + PAGE: condition 1, MICRO TIMING open (screen: `TRIG CONDITION (LEV).... Fill`); PAGE again: 2 (the overlined NOT Fill); a third PAGE: 0. The trig stayed after the release. TRIG 5 + TRIG 9 + PAGE: both 1, both trigs stayed.
- **With stock's MICRO TIMING open** (TRIG 1 + LEFT), PAGE set step 1 to 1.
- **Stock flows, nothing written:** PAGE alone, TRIG 5 + UP + PAGE (fill), FUNC + PAGE (PATTERN SCALE opened), and TRIG 5 + PAGE with GRID RECORDING off.
- **Trial verdict:** no crash, stall, freeze or skipped track; health 0 stalls, 0 errors. The trigs were removed and the pattern put back to C03 afterwards; nothing was saved.
- Not on the unit in QF01: a MIDI track and playing transport (QF02 below), an audio track with machine 4, patterns over 16 steps, a power cycle.

## Test procedure (agent)

Five runs on 3 December 2026; the last one, below, ran every unit step. The earlier ones stopped at step 1 (module:doctor judged the Rytm module of the same name: fixed in its own `Fix:` pull request), at step 7 once (the twin logged a late frame entry, a base event; the module has no frame code) and at step 9 (the first PLAY after the soak's Part reload stopped by itself: `device:price` now takes such a reading again, its own `Fix:` pull request). Step 5 was left out: the procedure's own ot_emu session starts without a card and stops at boot; the emulator runs above were made with a staged card.

### Test procedure: quick-fill-trig-condition 0.1.0-experimental, 2026-12-03

Build: revision `b2507c42cf35`, package `quick-fill-trig-condition.mwrm` SHA-256 `c44725aabe4c9a9752e864d2a625b7479e83147277ff83513875dffa2127b0a7`. `npm run test:procedure -- quick-fill-trig-condition --no-emulator --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc --price-base 'base d98e1b35 (development twin ad5835d6), MKII, OS 1.40C'`, 292 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft quick-fill-trig-condition` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- quick-fill-trig-condition --build-only --out /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/quick-fill-trig-condition.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/device-test.md /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/quick-fill-trig-condition.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C01: transport stopped, Part 1 on C01 reloaded; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/quick-fill-trig-condition.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --write --base 'base d98e1b35 (development twin ad5835d6), MKII, OS 1.40C' /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/quick-fill-trig-condition.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-npawelczyk-dev-modwerk--claude-worktrees-fx-low-mono-8b6c6c/fe78dae3-9c73-44d7-8eca-cd962ef83d75/scratchpad/proc/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| TRIG + PAGE three times, one trig | the cycle FILL, NOT FILL, none and the write stock's LEVEL editor does | QF01 (C02 T7, stopped), package `c44725aa` | passed: 1, 2, 0 in the trig word; MICRO TIMING showed Fill, then NOT Fill; the trig stayed after the release |
| While playing | the track is rebuilt while the sequencer reads it | QF02 (C02 T5, transport playing), TRIG 3 + PAGE three times, then once more | passed: 1, 2, 0, then 1; the trig stayed; the transport kept playing |
| A MIDI track | MIDI trig words sit elsewhere, rebuild of track + 8 | QF02 (MIDI mode, T1), TRIG 2 + PAGE three times | passed: 1, 2, 0 in the MIDI trig word; MICRO TIMING opened |
| Several held trigs | the lowest held step decides | QF01: TRIG 5 + TRIG 9 + PAGE | passed: both 1, both trigs stayed |
| MICRO TIMING already open | the refresh path, and its release | QF01: TRIG 1 + LEFT, then PAGE | passed: step 1 set to 1 |
| PAGE alone, FUNC + PAGE, TRIG + UP + PAGE, GRID RECORDING off | they must stay stock's | QF01 | passed: nothing written; FUNC + PAGE opened PATTERN SCALE |
| A window that binds PAGE, edit states 1 to 3, machine 4 | PAGE must stay stock's there | host gate (`verify.py`, 41 checks) | not run on the unit: host gate only |
| Steps 17 to 64 (page 2 to 4) | the page base names the step | host gate | not run on the unit: host gate only |
| Trial install, rollback, and a Keep | the loader | steps 7 and 8; the Keep on the flashed base d98e1b35 (`device try --accept`, 3 Dec 2026) | passed: inventory back after each trial; the kept module came back after a RAM boot of the twin and the boot back |
| A trial that expires with MICRO TIMING open and PAGE held | a release left pending | not run | not run: the next PAGE press clears it (host gate) |
| Persistence: a condition saved with the pattern, project reload, power cycle | it writes what stock writes (bank RAM, battery copy, edited flags) | not run by the agent | left to the submitter |
| DSP code, both cores, two instances | none: ColdFire only, one key handler, no DSP code | not run: nothing to test | — |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package c44725aabe4c, Octatrack MKII, OS 1.40C, development twin ad5835d6 of base d98e1b35, test:procedure steps 6, 7, 8, 9, 10; by hand QF01 and QF02; the developer's stage done (reported, below).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## On the unit (QF02, 3 Dec 2026)

- **Unit and build:** as QF01; package `c44725aa`, one 115 s USB trial, rolled back. Driven by the agent, state read from RAM.
- **Playing:** C02, track 5, GRID RECORDING, a trig on step 3, transport playing. TRIG 3 + PAGE: 1, MICRO TIMING open; PAGE: 2; PAGE and release: 0, MICRO TIMING closed; TRIG 3 + PAGE again: 1. The trig stayed and the transport kept playing.
- **MIDI:** MIDI mode, track 1, a trig on step 2. TRIG 2 + PAGE: 1 in the MIDI trig word, MICRO TIMING open; PAGE: 2; PAGE: 0.
- The trigs were removed afterwards and the unit put back on C01; Part 1 still equal to its saved copy. Trial verdict: no crash, stall, freeze or skipped track.

## Developer stage

Reported by the author (Nathaniel Pavel), 3 December 2026: package `c44725aa` kept on the flashed base `d98e1b35` with the author's other 16 modules, used by hand in GRID RECORDING on the MKII, working as expected. Saved patterns and a power cycle with a condition set: not reported.

## Performance

- CPU price on the unit: 0 (frame interrupt 51.1 % before and installed, `npm run device:price -- --write`, `evidence/cpu-price.json`).
- Key-press cost, `evidence/performance.json` (`npm run perf:audit -- check`), emulator, not hardware: ot_emu --mkii --dsp --dsp-rt --frame running the development twin with this package as a trial, executed instructions of the base's key dispatch per event. Dearest press 36,409 (one trig + PAGE, MICRO TIMING closed); MICRO TIMING open 19,178; three trigs 36,239; the taken PAGE release 90. Budget 26,600,000.
- Stress, same session: 42 presses of three held trigs + PAGE while playing, a STOP and a Part change every two presses; every press changed the condition, no hang, the trial still running at the end.

| check | result |
| --- | --- |
| record | key-press coldfire record for quick-fill-trig-condition@0.1.0-experimental |
| cycles | worst event 36409 of 26600000 cycles (0%) |
| stock benchmark | none: a key-press module adds nothing to the frame interrupt |
| stress | 42 presses of the dearest event while playing, no hang |

## Not tested

- An audio track with machine 4 in the Part, edit states other than 0 (host gate only).
- A window that binds PAGE with a trig held (host gate only: the key-cache check).
- Pattern lengths over 16 steps on the unit (the page base is host-tested).
- A saved pattern with a condition set, reloaded and after a power cycle (it writes what stock's MICRO TIMING writes).
