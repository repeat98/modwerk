# Pitchbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

5 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passes (43). The engine matches `reference.py` bit for bit in all four modes at the defaults and the dearest setting, every knob swept in each mode, PTCH and INTV through every semitone with VOC2 full, MODE changed through all four while playing (with and without a trig split every block), FDBK full with GLID sweeping, ARP at 30, 120 and 300 BPM, with the trig bit held and with trig splits, DLY2 full then back to 0, a knob word with an LFO's fraction bits, a MODE word with companion bits, garbage state before init, two seeds, and an FX1-sized slot (dry). Not two instances: dsp_host hands every instance the same buffer. Exact silence in every mode at the defaults, the dearest setting and every knob at 0, and a burst's tail ends in exact silence with FDBK and DLY2 full (10 s rendered).
- `python3 -B test_reference.py`: 21/21 (the polynomial within 0.1 cent of 2^x for every semitone; the ring holds the longest delay; the crossfade complementary and never negative; silence; tails; MIX 0 within 1 LSB of dry; the pitch on its target (SMTH +12, -12, +7; TIGHT +12) within 2.5 dB of all the energy; VOC2 adds the second interval; DLY2 delays voice 2; ARP steps a sixteenth at 120 BPM and a trig restarts it; DTUN drifts; the splice searches within range; one full call a block under a split; a MODE change fades, swaps and clears the offsets; full feedback with both voices dies away; DLY2 slides a sample a sample; a tempo change starts the sixteenth again; no feedback while a change is pending; the splice searches outward from 0; an FX1 slot passes dry).

A fresh-session code review (5 December) found these, each fixed and covered by a test above:
- With FDBK and VOC2 both high the loop gain reached about 1.7, so the feedback never died away. The feedback is now FDBK x 0.75 x (1 - VOC2 / 2): at most about 0.84 round the loop.
- Turning DLY2 jumped voice 2's read position by hundreds of samples a call (clicks). Voice 2's delay now slides a sample a sample.
- A MODE change with FDBK up wrote the window's jump into the ring, replayed after the fade. The feedback is off while a change is pending.
- After a tempo jump ARP raced through several steps. A tempo change starts the sixteenth again.
- The splice searched from -K upward and often ran out of silent time before the middle. It searches outward from 0.
- ARP restarted at the start of a call holding a trig; it now starts at the trig's sample.
- Not changed, documented: MIX and the MODE fade hold during a trig split's short calls. (Gone with ARP: ARP kept its own sixteenths from the tempo word; ARP was removed on 6 December 2026.)

Before that review, two bugs found while building: the crossfade's gain was limited only at full scale, so a silent head played inverted at full level (heard in the first prototype); and the first call seeded the pitch step into the wrong word.

## Sound quality

`npm run fx:audit` on renders from `dsp_host` of this engine (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`, the dearest setting: FDBK, VOC2, DLY2, DTUN, GLID, TONE and WIDE at 127), 5 December 2026:

- Idle is digital silence and DC passes in every mode, alone and under a tone (-54 to -57 dBFS from -60 dBFS in, limit -45). Before the feedback fix the loop raised DC to -43.5 dBFS and the tail never settled.
- The audit's harmonic and aliasing figures do not apply: it measures against the input's frequency, and a pitch shifter moves the energy away from it. At -1 dBFS with full feedback and both voices, the spiral reaches full scale and is limited there (1,000-4,400 samples a tone), by design at those settings.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`, 5 December 2026: the sample loop is 410 words; measured unsplit 402.9 to 403.6, worst 409.7 (the moving pattern with a split of 10 frames); stress clean (eight instances, per-core peaks 1,622.9 and 1,614.3, 0 clobbers, 0 stray writes). 1.30x SPRING REV (314.19), 1.24x DJ EQ (330.94), justified in the record. The base admits up to about 414 executed instructions a slot (7/4 against 726 chip cycles); a 420 declaration was refused on the unit (loader refusal 6), which is why light calls exist.

## On the unit

### Test procedure: pitchbox 0.1.0-experimental, 2026-12-05

Build: revision `1a40a863ec8b`, package `pitchbox.mwrm` SHA-256 `00d3425ac6c4b475961f3f97ee57835bc2a6f3d91ca7dc14b4309e2670098a94`. `npm run test:procedure -- pitchbox --package <run>/../pitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 554 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft pitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../pitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A02, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../pitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../pitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 00d3425a, Pitchbox on T1, T2 and T5 FX2 at once (both cores) while the pattern played: the defaults; MODE stepped TIGHT, GRIT, ARP; TONE, WIDE, GLID, DTUN and DLY2 at 127; VOC2, FDBK and MIX at 127 with PTCH swept down and up; MODE back to SMTH with the feedback up. Health after each: 0 stalls, 0 errors, no crash, CPU 636-683. After STOP: stall none recorded, latest entry 42.6 us late (0 in the guard's window). The main and setup pages match the README; every label fits (SMTH, TIGHT, GRIT, ARP, DLY2). The sound not judged here (the author's stage). STOP, Part reloaded (working = saved), the trial rolled back | `device try`, `pick:`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | media/ot-controls.png, media/ot-location.png, hand-arp.png, hand-setup127.png, hand-main.png |
| 12 | Submitter's own stage | unit | passed, as reported by jrs1717 (5 December 2026): on the flashed base ddb56b72, `device try 00d3425a --seconds 60 --accept` (no crash, stall, freeze or skipped track; kept set 22 to 23, only Pitchbox added); Pitchbox picked on FX2 with MODE and knobs set, played, the Part saved, a power cycle: "everything survived" | `device try --accept` |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX2 on both cores | the ring needs the slot's buffer | step 7; step 11 (T1, T2, T5 at once) | passed: five placed at once, CPU 677, core 1 peak 847, core 0 peak 770 per mille; no crash, stall or dropped frame |
| The frame-cost curve, playing | the per-call work runs once per 16 frames | step 9: `device:price --curve T1,T3,T6,T7` | passed: rest 0, first 0.2, each 0; empty and medium patterns admitted (longest frame 90.6 %) |
| MODE through all four while playing, FDBK up | the window jumps under the heads | step 11; verify.py with and without splits | passed: no stall or crash; clicks are the author's to hear |
| Every knob at 127 | the most feedback, delay and modulation at once | step 11 | passed: no stall or crash |
| Full feedback with both voices | the loop gain | test_reference.py: the tail dies away; verify.py: exact silence after 10 s | passed in the model and dsp_host |
| Persistence | knob bytes saved in the Part | step 12 | passed (the author, after a Part save and a power cycle) |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 00d3425ac6c4, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage passed (Keep, Part save, power cycle).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Trials on the author's unit

5 December 2026, the author's MKII on development twin 117eb07f of base ddb56b72 (OS 1.40C), 2-minute RAM trials on T1 FX2 of the test bank's A01, each rolled back and the Part reloaded after:

- The first prototype (47f058d6, two trials): "Sounds really good". That build had the crossfade bug fixed since (a silent head played inverted).
- The upgraded build (a1a2947f, two trials: the waveform-matched splice, DLY2, the drifting detune, ARP, light calls): "sounds really cool!"

## The cost pass (6 December 2026)

At the developer's request (their sets ran out of DSP room with several of their effects at once), the engine was made cheaper: bit-exact savings (head B from head A's phase, per-call constants, immediates, a leaner crossfade) and one trade: a 24-bit phase, the pitch within 0.21 cents of target (inaudible). DSP code 1306 to 1224 words; perf.py worst 409.7 to 346.3 executed instructions a sample. verify.py bit for bit against reference.py, test_reference.py and perf.py's stress run (clobbers 0, stray 0) pass; evidence/performance.json re-measured and stamped. Instruction forms new to this engine (parallel moves and the like) pass dsp_host's decode gate; not yet run on a unit: the test procedure comes next. The developer waived their listening stage for this build ("I'll accept each listen and keep with out listening").

### The cost pass's build on the unit (package e0626e93)

**Replaced.** This package is superseded by the ARP removal and the spread-out ring clear below, so its steps 11 and 12 and its edge-case table will not be filled in here. Steps 1-10 passed as recorded. The author kept it on the flashed base on 6 December 2026 in place of 00d3425a (the cost-pass Keeps: `device try --seconds 60 --accept`, no crash, stall, freeze or skipped track logged; listening waived by the author).

### Test procedure: pitchbox 0.1.0-experimental, 2026-12-06

Build: revision `be19db67fe07`, package `pitchbox.mwrm` SHA-256 `e0626e93e49bc18eb95064a828589cffef1eb61a3d5e3c59199227d99941c71f`. `npm run test:procedure -- pitchbox --package <run>/../pitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 552 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft pitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../pitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../pitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../pitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| | | | |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Replaced: see the sections below.


### ARP removed (6 December 2026)

The maintenance review found that ARP kept its own clock: it stepped sixteenths from the tempo, ignored track speed and swing, and kept stepping while the transport was stopped. The author chose to take ARP out of this first release and bring it back once the base gives DSP effects a step clock.

What changed: MODE has three settings (SMTH, TIGHT, GRIT). In the engine only ARP's code was deleted: the tempo word's division (and the divide routine only it used), the trig word's read, the figure's step count and the figure's choice of voice 1's semitone. Nothing was added: no new register, role or instruction form. A MODE word of 3 (the drafts' ARP) still clamps to 3 and selects SMTH's window, so the DSP plays SMTH for it. A Part or lock saved with MODE on ARP is past the knob's new count of 3, which docs/module-guides/effects.md warns the panel can trip over: set MODE elsewhere before installing this build over a draft with ARP.

Host evidence (not hardware evidence):
- The other modes are bit for bit the same as before. SMTH, TIGHT and GRIT rendered in 27 scenarios each way (defaults, dearest, every knob swept, swept with trig splits, the tempo and trig words set four ways, MODE changes among the three, with and without splits), both reference.py and engine.asm in dsp_host: every render's hash identical before and after the removal.
- verify.py: 38 gates pass, bit for bit against reference.py. Removed with ARP: its three tempo gates (30, 120 and 300 BPM), the held trig bit, ARP with a trig split, and ARP's runs of the per-mode gates (defaults, dearest, every knob swept, silence and tail). Added: a MODE word of 3 with a trig and a tempo word matches the model and plays exactly SMTH. The MODE-change sequence still steps through a word of 3.
- test_reference.py 21/21: the ARP figure test was replaced by "a saved mode 3 plays SMTH".
- perf.py and perf:audit: worst 343.3 executed instructions a sample (moving, split 11), 1.09x SPRING REV (was 346.3); static 329; stress run: clobbers 0, stray 0, 4 per core. DSP code 1224 to 1124 words.

Package: `pitchbox.mwrm` SHA-256 `8890d91cee95ce4c345590330b0734835628caa1976feeae6160f35cfb0ca7d5`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 344 --cycles-kind executed --state 96 --buffer 15426 --slots fx2` (1124 DSP words, 3 relocations). Rebuilt after committing these records: the same hash.

The screens show no ARP (the setup page shows MODE's current value, SMTH), so they need no recapture.

#### On the unit: the test procedure FAILED at step 7 (package 8890d91c, 6 December 2026)

On the development twin 117eb07f of base ddb56b72 (MKII, OS 1.40C), `npm run test:procedure -- pitchbox --package 8890d91c…`: steps 1-4 and 6 passed; step 7 (device:test) failed; steps 8, 9, 11 and 12 not run; step 10 put Part 1 back (working = saved).

- What ran: six Pitchbox instances placed at once (T1-T3 and T5-T7, the same six as e0626e93's passing run; CPU 730, core 1 mean/peak 625/645, core 0 776/791 per mille), the knob sweep, then the rapid Part switches (Part 2, 3, 4, 1, … about every 50 ms).
- What happened: the DSP frames stopped during the Part switches (stall record 2, tick 2499297; one 728 us frame gap two frames before the last; job1 -2; neither core waiting on the host). The queued bank change then did not land, Part 1 was not back as saved after the reload and the tracks' FX were not as before. The device:test verdict: "frames stopped (after the Part switches)". The frames had not resumed when the run ended (two health reads, frames unchanged).
- Not to be kept: this package is not on the Keep list.

Diagnosis without the unit (no cause established):
- The engine diff against e0626e93 deletes ARP's code only (the tempo division and its divide routine, the trig-word read, the figure step and choice); no remaining code reads the state words ARP used ($33, $3a-$3c), no label falls through differently, the register roles are unchanged and nothing was added. Init, the full-call path, the sample loop and pbmd are the same instructions as in e0626e93 and 00d3425a, both of which passed this step 7, Part switches included.
- Load is the same: e0626e93 placed the same six instances at nearly the same load (CPU 723, core 0 peak 777); perf.py per mode is within 1 instruction a sample (SMTH, TIGHT, GRIT 340.6-340.9 with a split).
- Hypotheses, ranked: (1) init clears the whole 15,426-word ring in one call with a register-count `do` (unchanged since 00d3425a; Glitchbox clears no ring and Grainbox 871 words), so a Part switch that re-picks several instances on one core in the same frame may overrun the frame (the 728 us gap) and, by timing, sometimes stop the chain: intermittent, which would explain earlier passes. (2) The test's state differed: the knob sweep ends each select at its last value, so this run switched Parts with MODE on GRIT (512-word window, the search every call) where e0626e93's ended on ARP (SMTH's window). (3) A base-side fault in the Part-switch re-pick path, independent of the module.
- Next unit runs must tell these apart: test:procedure again on 8890d91c (a pass points to an intermittent fault, not the removal), and on e0626e93 with MODE left on GRIT before the Part switches. If the init clear is the cause, the fix is to clear the ring over several calls (or not at all, letting the heads read silence until the ring has been written), which changes the first calls' output and needs the model and gates to follow.

### The ring cleared a chunk a call (6 December 2026)

After 8890d91c's step-7 stall the maintainer chose the fix for the leading hypothesis: init no longer clears the 15,426-word ring in one call. Init now only clears the state and notes three words ($03 the ring words left, $04 the next chunk's first word, $05 the last chunk's); each of the first calls clears 256 words of the ring with `do #256` (a fixed count, the form init's state clear and other shipped modules use) and passes the frames dry; the 61st call clears the last 256 words (overlapping the chunk before, so no write passes the ring's end), and the effect starts on the next call from the state init left. A Part switch that starts several instances in one frame now costs each about 280 instructions a call instead of about 15,500. The register-count `do x0` init used is gone. The cost: the first 61 calls (about 22 ms at one call a 16-frame block, half that with trig splits) pass the track dry before the shift is heard.

Host evidence (not hardware evidence):
- verify.py: 40 gates pass, bit for bit against reference.py, which models the clear. New: two instances started in the same frame on their own FX2 buffers (Y:$4000 and Y:$8000), both filled with garbage, each matching its own model. The two-seed gate (state and Y filled with two different seeds) shows nothing is read before it is written. Not covered: a re-init in the middle of play (dsp_host calls init once); that is what the unit's step 7 does.
- test_reference.py 23/23. New: the first 61 calls pass the track dry and leave every ring word cleared, none past the ring's end; a trig split clears a chunk a call; after the clear the effect plays exactly as a fresh start with a cleared ring (so SMTH, TIGHT and GRIT sound as before once it has started). Dropped: "a tempo change starts the sixteenth again", which ran MODE 3 and checked ARP's step word that nothing writes any more.
- perf.py and perf:audit: worst 341.3 executed instructions a sample (dearest TIGHT, split 5), 1.09x SPRING REV; static 329; a clear call is at most about 280 instructions; stress run clobbers 0, stray 0. DSP code 1155 words (1124 before: the clear's 31 words).

Package: `pitchbox.mwrm` SHA-256 `5c193596aab96dc17beedd66bc3faeb40cd7db1c18e677186bcf096401f70d21`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 342 --cycles-kind executed --state 96 --buffer 15426 --slots fx2` (1155 DSP words, 3 relocations).

On the unit: test:procedure steps 1-11 passed on 5c193596 (below); the author's Keep is still to come. A saved Part or lock with MODE on ARP should still be moved off it before installing (README).

#### Test procedure: pitchbox 0.1.0-experimental, 2026-12-06

Build: revision `c513d3884b55`, package `pitchbox.mwrm` SHA-256 `5c193596aab96dc17beedd66bc3faeb40cd7db1c18e677186bcf096401f70d21`. `npm run test:procedure -- pitchbox --package /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/rm2-pitchbox/pitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run`, 550 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft pitchbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/device-test.md /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/rm2-pitchbox/pitchbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A03, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/rm2-pitchbox/pitchbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/rm2-pitchbox/pitchbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/unit-pitchbox/run/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 5c193596 (6 December 2026, one 120 s trial on the development twin), Pitchbox on T1, T2, T3, T5, T6 and T7 FX2 at once (both cores), T1's MODE on GRIT, the pattern playing: four rounds of rapid Part switches (Parts 2, 3, 4 and back to 1, 60 to 300 ms apart, about 50 switches; each return to Part 1 starts all six again); then on T1 TONE, WIDE, GLID, DTUN and DLY2 at 127 and MODE GRIT, TIGHT, SMTH; PTCH -12 and +12, FINE, VOC2, FDBK and MIX at 127, INTV -12, then FDBK back to 0. Health after each: 0 stalls, 0 errors, no crash, CPU 649-733; no new stall record (the only one is 8890d91c's). MAIN recorded over USB (UR44 inputs 1-2) for 30 s while the controls moved: no gap under -60 dBFS in 50 ms windows; CUE not judged (nothing in this Part is sent to it). The setup page shows SMTH, TIGHT, GRIT. The sound not judged here (the author's stage). STOP, Part reloaded (working = saved), the trial rolled back, inventory empty | `device try --seconds 120`, `pick:`, `part1`-`part4`, `enc`, `png:`, `health`, `stall`, `reload`, `ur44rec.py` |  |
| 12 | Submitter's own stage | unit | passed (6 December 2026): kept on the flashed base ddb56b72 with the author's OK (`device try 5c193596 --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set stayed 24, Pitchbox replaced in place); then, as reported by jrs1717: Pitchbox picked on an FX2 with knobs set, played, the Part saved and reloaded, a power cycle: "everything survived". Listening waived by the author for the cost pass | `device try --accept` |  |

##### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Six instances, rapid Part switches | each return to a Part starts every instance again in the same frame: 8890d91c's stall | step 7; step 11 (about 50 more switches, T1 on GRIT) | passed: no stall, error or dropped frame |
| Many first calls at once | the spread-out ring clear | step 7, step 11 | passed |
| Every knob at its end, all three modes | the most feedback and modulation on the new code | step 11 | passed: no stall or crash; MAIN without gaps |
| The frame-cost curve | the clear's calls and the per-call work | step 9 `device:price --curve T1,T3,T6,T7` | passed: empty admitted (longest frame 37.3 %), medium admitted (86.8 %), 0 dropped, 0 stalls |
| Persistence | knob bytes saved in a Part | step 12 | passed, as reported by the author: Part saved, reloaded and a power cycle: "everything survived" |

##### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

##### For the pull request

Tested on a unit: package 5c193596aab9, MKII, OS 1.40C (development twin 117eb07f of base ddb56b72), test:procedure steps 6-11; the developer's stage done (kept on the flashed base, Part saved and reloaded, power cycle: "everything survived"; listening waived).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").


## Windows per pitch, the trig dive, MIX's crossfade and the FDBK 127 freeze (9 December 2026)

Four changes the author approved, under one rule: no more work a sample (all of it once a frame, at a splice or at a trig). Host evidence only; **not yet on a unit**.

1. **Each voice's window follows its pitch** within MODE, as (long, mid, up): SMTH (2048, 2048, 1024), TIGHT (2048, 1024, 512), GRIT (1024, 512, 512) samples. Long under 1.5 semitones either way (FINE, DTUN, unison) and from -6.5 down; up from +6.5; the mode's own between. The pitch counted is PTCH or INTV with FINE and DTUN's drift, not a dive. Chosen by measuring the model on 110 and 440 Hz tones: downward, longer windows were always purer (TIGHT -12 at 110 Hz: -9.7 dB of the energy off the note at 256, -1.4 at 1024, +0.8 at 2048); upward, a half window flutters less (envelope ripple 0.037 against 0.053 for TIGHT +12) but 256 samples broke an octave up into a buzz (-40 dB), so GRIT keeps 512 for big upward shifts. A window halves or doubles only while one head plays alone (1/64 of a cycle from its fade either side) and the other is silent: the phase keeps its high bits and its low bits are doubled or halved, so the playing head's frame and fraction stay exact (its offset takes the change in whole frames) and the silent head starts afresh (offset 0, its search again); an upward voice doubles only once its head is past 2C, so an audible head never reads under DMIN. MODE starts both voices at phase 0.36 (where any change is allowed: at unison the phase barely moves). A window change takes that call's splice candidate. Each head's offset is now set to 0 when it wraps (its search then improves on it). Latency now varies with the pitch (README).
2. **GLID in two halves.** 0-63 glides as before over the old range rescaled (0 at once, 63 the slowest step, 0.1.0's 126). 64-127: knob changes are at once, and a trig of the track (r6+$12 bit 15) in a full call sets q/4 = GLID (q 2 at 64, nearly 4 at 127: an octave to nearly two above); each voice's step becomes 1/4 + q (s' - 1/4), so its ratio is q times the set ratio (capped at 5, about 28 semitones up), and q - 1 falls toward -1/16 at K = 0.00094 + 0.033 (2 (1 - GLID))^3 a call, landing exactly on the pitch: about 30 ms at 64, 250 ms at 96 and 1.5 s at 127. The step words are now s / 2, so a ratio up to 5 fits. Without a trig the voices hold their pitch.
3. **MIX is a crossfade**, Glitchbox, Grainbox and Loopbox 0.2.0's law: the wet's gain D = m (2 - m) x the wet's level (a run), the dry's gain K = 1 - m^2 kept as K - 1 = -(m^2 + 2m below an LSB) (a run that lands exactly when under 16 LSB away), so MIX 0 is the dry bit for bit, MIX 127 (snapped to m = 1) the wet alone exactly, 64 both 3/4 (about 2.5 dB down). Both glide over a call. The MODE change's fade (the wet's level) is now worked out once a call (a 16th of the way) and folded into the wet's run, so the sample loop has one run fewer: it is 3 instructions shorter even with the freeze's input gain.
4. **FDBK 127 freezes.** F (0..1/2) moves 1/256 a full call (46 ms either way) toward 1/2 while FDBK is 127 and no MODE change is pending; the input goes into the ring at 1/2 - F and the feedback is FDBK's x 0.75 x (1 - VOC2 / 2) blended by 2F to 0.999 x (1 - v + v^2 / 2), whose loop gain stays at most 0.999 with both voices in phase, so it neither grows nor (at unison or downward) dies quickly. TONE stays in the frozen loop (a low TONE fades the drone darker). The quiet test cuts nothing that still sounds (it needs the wet under -96 dB). A MODE change while frozen lets the frozen sound go: the feedback is off while it is pending (as before), F falls meanwhile, and the new mode records and freezes again. Nothing waits on fresh audio, so nothing deadlocks while frozen. Leaving 127 fades the input back in over 46 ms.

The cost pass that kept the frame's work at today's level: each full call works out one voice's drift, pitch and window in turn (both on the first call, which does no splice), so a knob reaches its voice within two calls (0.7 ms); the search's "still silent" test is a phase compare instead of the crossfade's gain; the freeze's blend is skipped while F is 0; a split frame's first call (the dispatcher's a1 = 0, as Grainbox reads it) is light and the frame's last call does the work, replacing the frame count, so under a trig split the full call starts at the trig; the drift's phase moves 16 steps a full call.

Tests and gates restated, and why:
- verify.py gate 1: the state now runs to X:(r7+$71) (114 words: per-voice windows, the dive, the freeze, the cut run); STATE_LAST $5f to $71.
- verify.py gate 2, "a saved MODE 3 plays exactly SMTH": both renders now carry the same trig word (the dearest setting has GLID 127, so a trig dives both).
- verify.py gate 3, a burst's tail ends in exact silence: at FDBK 126, the most that still dies away (127 freezes now); a new gate freezes for 2 s, brings FDBK down and checks that the tail then ends in exact silence.
- test_reference.py: MIX 0 is the dry track bit for bit (was within 1 LSB); full feedback dies away at FDBK 126 (was 127); the splice's offsets stay within K plus half a window (a playing head carries what a window change moved into its offset until its wrap; was within K); a MODE change test plays +4 in both voices, the middle window, so no window change follows the swap; the light-call test passes the split's first call as first; the ring test takes the longest window of any mode; the crossfade test reads the new MODES layout. Every existing render's digest changes (the windows, the MIX law, the step words), which is why verify's cases were not compared with 0.1.0's outputs.

Added: test_reference.py, classes Windows (the window per pitch in each mode at every boundary; the thresholds in semitones with FINE; the playing head's place exact at every change and its gain whole, 10+ changes in each mode; no click at any change: the step across it no bigger than the voice's steps around it), Dive (a trig starts q/4 = GLID and the targets return to the set pitch exactly; q = 2 doubles the ratio; 30-45 ms at 64, 150-400 ms at 96, 1-2 s at 127; no trig: GLID 127 and 64 render the same as GLID 0; the lower half's step; the dive starts on the trig's sample under splits at 1, 5, 8 and 13; a trig every frame holds the top), Mix (127 the wet alone, 64 even at 2.5 dB down, the law at seven points, a sweep click-free), Freeze (sustains within 1.5 dB over 1.2 s at unison and an octave down with nothing coming in; the input's gain falls 1/256 a call to 0 and back; no click entering or leaving at MIX 100 and 127; quiet input does not cut a held freeze; MODE changes, PTCH, a dive and DLY2 while frozen all go through and recording resumes; TONE stays in the loop). The model now asserts that an audible head reads at DMIN or more and inside the ring. verify.py: PTCH and INTV across every window boundary in each mode (and split), unison, a trig every frame at sample 0, 1, 7 and 13 split there, the sample bits without bit 15, the dive's fall with single trigs (a test build reading the trig from VOC2's bit 22, since dsp_host's trig word is the same every frame; unsplit and split 5), MIX swept and with an LFO's fraction bits, the freeze in and out with a MODE change while frozen (and split). perf.py: the dive with a trig every frame, the windows moving in TIGHT and GRIT, the freeze in and out.

Results (9 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac):
- `python3 -B verify.py`: 58 gates pass, about 20 s. Cycle meter at the dearest setting: SMTH 335.7, TIGHT 335.9, GRIT 336.0.
- `python3 -B test_reference.py`: 44/44, 73 s (23 before, of which 21 kept as they were and 7 restated as above; 21 added).
- `python3 -B perf.py`: static 330; measured defaults 335.4 / 337.2 with a split; moving 338.1 / 338.8; dearest SMTH, TIGHT, GRIT 336.0-336.4 / 338.2; dive with a trig every frame 338.1 / 339.9; windows TIGHT 336.6 / 339.5; windows GRIT 336.8 / 339.6; freeze 336.4 / 338.2. Worst 339.9 (the dive, split 1): 1.4 under 0.1.0's 341.3; 1.08x SPRING REV. Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,350.2 and 1,344.5 of 3,120.
- `npm run perf:audit -- check sdk/drafts/pitchbox/evidence/performance.json --stamp`:

| Check | Result |
|---|---|
| record | dsp record for pitchbox@0.1.0-experimental |
| cycles | 4 x 330 = 1320 of 3120 per sample per core (42%), measured 339.9 per instance |
| stock benchmark | 339.9 vs SPRING REV 314.19 (1.08x); the dearest stock effect is 330.94; justified in the record |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

Package (not on a unit): `pitchbox.mwrm` SHA-256 `6a28f3c61d416772f7119d09e158c40695ac06f884fbbcaa0bcd9933b057685f`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 340 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` (1705 DSP words, 3 relocations; 1155 before).

Not yet on a unit: the test procedure, how the windows, drops, crossfade and freeze sound, and the load of the larger program (1705 words) beside other modules. What the unit's run should add to its edge cases: drops on a pattern with trigs on every step and with swing, a trig split at every position, the freeze held for minutes with MODE, PTCH and DLY2 moved, Part switches while frozen, and the windows changing while FDBK is high.

### Test procedure on package 6a28f3c6 (9 December 2026): step 7 blocked by the test tool

`npm run test:procedure -- pitchbox --package scratchpad/pb4/pitchbox.mwrm` on the author's MKII, development twin of ddb56b72 (117eb07f) RAM-booted fresh after a power cycle: steps 1, 3, 4, 6 and 10 passed; 2 judged by module:doctor --draft; 5 not run (no emulator); 7 failed with "No PITCHBOX in the FX2 chooser" on both picks, so 8-9 did not run. Cause, checked on the unit: the trial module's descriptor sits at 0x40d6xxxx, above the twin's development MEM window (reads end at 0x40cfffff), so the name pick cannot read it. The previous kept Pitchbox package 5c193596, which passed this step on 6 December, now fails the same way, so it is the twin's placement and the tool's name lookup, not this build. Picked through the FX2 chooser by button steps the module installs and runs (trial verdict: no crash, stall, freeze or skipped track; DSP health 0 stalls). Steps 7-9 not run on this package.

### Test procedure on package 6a28f3c6 with the pick fix (9 December 2026)

Rerun with the device session started from a local tools branch (fix/device-pick-unreadable-name, 885f3ccea: `pick:` takes the one chooser row whose name lies outside the twin's MEM window and whose descriptor is its own; not part of this module). Steps 1, 3, 4 and 6-10 passed, 2 judged by module:doctor --draft, 5 not run (no emulator). All at once: six copies placed, core peaks 790 and 688; admission empty and medium admitted, 0 dropped, 0 stalls; DSP health after: 0 stalls; Part 1 back as saved. Steps 11-12 to do. Not yet heard by the author.

### 6a28f3c6 passes the track dry on the unit; the full call no longer read from the dispatcher's a register (10 December 2026)

**Seen on the unit** (the author's MKII, twin 117eb07f of base ddb56b72, by the device session): 6a28f3c6 picked on T1 FX2, placed and running ("PITCHBOX @3103 +1705 T1 FX2"), but at PTCH +12 and MIX 127 the recorded MAIN had the spectrum of MIX 0 (peaks 542 and 1221 Hz, centroid about 2050 Hz both): no octave up, and MIX changed nothing. 5c193596 on the same unit, Part and steps shifted at MIX 127 (peaks about 2510 Hz, centroid 5115 Hz). Steps 1-10 had passed, but they do not judge the audio.

**Cause** (found in dsp_host; on the unit only part of it, see the next section): 6a28f3c6's proc took the dispatcher's a register as "this call ends the frame" (a1 nonzero) and did a frame's control work only then, or on the very first call. dsp_host hands every unsplit call a1 = $010000. 5c193596 never read a. On the unit's FX2 calls a is evidently not that flag. A test build that loads a with 0 at every entry gives what the unit showed: the first call after the ring clear reads the knobs once, and every later call is "light", holding the runs and the targets. MIX, PTCH and every other knob never reach the sound again, and with MIX at 0 (or unset) at that first call the track passes dry for good.

**Fix:** the full call is decided from the dispatcher's r0 and n7, the facts measured under the port: (r0 + 2 n7) mod 32 = 0 when the call ends the frame (unsplit, r0 = 0 and n7 = 16; a split's second call, r0 = 2 x split and n7 = 16 - split). A split's first call (r0 = 0, n7 = split) only plays. Nothing reads a any more. The model is unchanged (its `first` flag was already this). $35 is no longer used.

**Gate added** (verify.py gate 2): test builds that load a with 0, and with garbage ($5a5a5a), at every proc entry, with MIX and PTCH moving, unsplit and split 6, must match the model. On 6a28f3c6's engine the a = 0 builds fail at block 120 (the first knob change), and so does garbage with a split. They pass after the fix.

Results (10 December 2026, same tools, dsp_gate.py 4c33a6ac):
- `python3 -B verify.py`: 63 [PASS] lines, about 21 s (59 on 6a28f3c6's source, where the record above counted 58; 4 added). Cycle meter at the dearest setting: SMTH 335.8, TIGHT 336.0, GRIT 336.1.
- `python3 -B test_reference.py`: 44/44.
- `python3 -B perf.py`: static 330; worst 340.1 (the dive, a trig every frame, split 1; 339.9 before: the test runs once a call). Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,351.2 and 1,345.2 of 3,120. perf:audit check passed and stamped.

Package (not on a unit): `pitchbox.mwrm` SHA-256 `bcab56a8834a3964fb00e101de3addc4e5619f2165fbf2ab0dda381105b850b9`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` (1708 DSP words, 3 relocations).

To check on the unit: at MIX 127 and PTCH +12 the recorded MAIN is an octave up (centroid well above MIX 0's), and MIX and PTCH move the sound while it plays. Still unconfirmed on a unit: the trig word r6+$12 bit 15 that GLID's dive reads, which only dsp_host has ever given.

### bcab56a8 still dry on the unit: a light call never follows a light call (10 December 2026)

**Seen on the unit** (the same twin, T1 FX2, T1 the only source; by the device session). bcab56a8 was still dry at MIX 64, 127 and 0, at PTCH -12 and at GLID 100: every recording had the same spectrum (peaks 542 and 1221 Hz, centroid 2050-2100 Hz). Diagnostic packages built from scratchpad copies of the engine (none committed) narrowed it down:
- 5c193596's engine with 600 unreachable nops (1755 words, @3053) and with 245 (1400 words, @3408) both shifted as 5c193596 does, so size and placement are not the cause.
- bcab56a8's engine with its output replaced by the raw wet (TONE's states) was silent: TONE's coefficient is set only in a full call.
- The Loopbox session's probe measured the unit's call shape: mostly 8-frame calls, with n7 between 8 and 16 and r0 not always 0 (splits).

**Cause:** bcab56a8 took a call as full only when r0 + 2 n7 is a multiple of 32, i.e. it ends a 16-frame block. On the unit's 8-frame calls that is almost never true, so after the very first call every call was light: the runs and targets held, MIX, PTCH and TONE never reached the sound, and the output stayed the track dry. 6a28f3c6's a-register rule failed the same way.

**Fix:** a call that ends short of the block is light only when the call before it was full ($35 records a light call), so there are never two light calls in a row. The very first call is full, as before. Under dsp_host's 16-frame blocks and trig splits this is exactly the previous behaviour (a split's first call light, its second full), so every existing test and gate stands unchanged. On 8-frame calls every second call is full. The model (reference.py) takes the same rule, told where each call ends in the dispatcher's buffer.

**Gates added** (verify.py gate 2): 8-frame calls from the very first call, unsplit and split at 3 and 5, and 16-frame calls split at 1 and 15, with MIX and PTCH moving, each also with a = 0 at every entry: the output must match the model. On bcab56a8's engine the 8-frame cases stay frozen from block 120, the first knob change.

Results (10 December 2026, same tools, dsp_gate.py 4c33a6ac):
- `python3 -B verify.py`: 73 [PASS] lines, none failed. Cycle meter at the dearest setting: SMTH 336.1, TIGHT 336.3, GRIT 336.4.
- `python3 -B test_reference.py`: 44/44, unchanged.
- `python3 -B perf.py`: static 330; worst 340.7 (the dive, a trig every frame, split 1; 340.1 before). Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,353.5 and 1,347.0 of 3,120. perf:audit check passed and stamped.
- With 8-frame calls (x:$20d = 8 in dsp_host, the dearest setting) the worst block is 378.6 unsplit and 383.1 with a split: a full call's work falls on 8 samples. Per 16 samples it is one frame's work, as before.

Package (not on a unit): `pitchbox.mwrm` SHA-256 `e7ffc63b300e36be610c1c1e501e327731ca0ce23e0a0dd2e02a7bf0e3f66262`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` (1714 DSP words, 3 relocations).

To check on the unit: at MIX 127 and PTCH +12 the MAIN is an octave up; MIX, PTCH and TONE move the sound while it plays. Still unconfirmed on a unit: the trig word r6+$12 bit 15 that GLID's dive reads, and where a dive starts on the unit's call shape (it starts in the first full call that sees the trig word).

### Test procedure on package e7ffc63b (pb6, 2026-12-10, twin)

`npm run test:procedure -- pitchbox --package pitchbox.mwrm --share … --no-emulator --soak-pc-channel 11 --soak-auto-channel 11` on the author's MKII, OS 1.40C, development twin 117eb07f of base ddb56b72 RAM-booted, Part 1 on A01 (scene locks cleared and saved by the author first): steps 1, 3, 4 and 6-10 passed (610 s); 2 judged by module:doctor --draft, 5 not run, 11 and 12 to do. All at once: six Pitchbox placed (CPU 728, core 1 616 / peak 645, core 0 766 / peak 814). Admission: empty admitted, longest frame 36.5 %, medium admitted, longest frame 87 %, 0 dropped, 0 stalls. Recorded on MAIN over the UR44 before the run, crossfader on scene B's side: MIX 0 centroid 1939 Hz, MIX 127 2867 Hz, PTCH turned down 2081 Hz: the shift and MIX follow the knobs. Earlier "passes dry" readings on 6a28f3c6 and bcab56a8 were partly scene A's locks on T1 FX2 with the crossfader on A.

### Author's listen, package e7ffc63b (pb6, 2026-12-10)

Twin 117eb07f, T1 FX2, crossfader on scene B's side, two 120 s trials, rolled back and Part 1 reloaded after each. Reported: "mix worked". GLID's glide and dive not yet commented on.

## GLID glides further and swoops at a steady rate (11 December 2026)

The author heard GLID on e7ffc63b and found it "isn't doing much": almost all of the lower half was instant (the step a call was (1 - 2t)^3, 1/8 at GLID 32, a 3 ms time constant), and the dive fell exponentially, so most of it went at once and the rest crawled. The approved spec, as built:

1. **GLID 0** as before: pitch changes at once (the step a call is now exactly 1), no dive.
2. **GLID 1-63** glides pitch changes by g a full call, g = (c0 - GLID c1)^32: five squarings of a line in GLID, about exponential in GLID, so the times are spread roughly evenly on a log scale. Chosen over a table (64 words would not fit: the state may not pass X:(r7+$83)) and over the 2^x polynomial (longer). c0 $772aee, c1 $299635 put a +12 jump 95 % of the way (in cents) at 10 ms at 1 and 4 s at 63. GLID 63's g (2046 / 2^23) is 0.1.0's slowest step, so a long downward glide still stalls within 4096 LSB of its target as before (a -12 slide at 63 ends about 7 cents sharp; at 32, 0.3).
3. **GLID 64-127, the dive:** a trig sets q/4 = min(2 GLID - 1/2, $7f0000): q 2 (an octave above) at 64, 3 at 80, 3.97 (two octaves less 14 cents, q/4's limit) from 96 on. Each later full call multiplies q by 1 - k, k = (c0' - GLID c1')^4 (two squarings, c0' $39d37f, c1' $2b9f70), set at the trig, until q falls under 1, where it is set exactly to 1 (QUARTER): a constant fall in octaves, no overshoot, no crawl. A new trig restarts it.
4. **Cost:** the squarings run once a full call. The trig test now branches on the AND's own Z flag (the reload through y0 and the tst are gone), the trig path goes straight to the targets' dive branch and the lower half straight to the plain copy. Static 330 as before; worst 340.6 against 340.7 before, inside the declared 341. Nothing in the sample loop changed, nor the light and full call rule, the mode fade or the freeze.

Offline evidence, `reference.py` (bit for bit with `engine.asm` in dsp_host, verify.py), voice 1's ratio each full call (16 frames, 0.363 ms), PTCH 0, MIX 127; the CSVs are outside the repository:

| GLID | Dive starts | Half way | Lands exactly on the pitch | Fall rate, first 40 % / last 40 % |
| --- | --- | --- | --- | --- |
| 64 | +1200 cents | 20.3 ms | 40.3 ms | 30,000 / 29,488 cents a second |
| 96 | +2386 cents | 169.1 ms | 337.8 ms | 7,071 / 7,056 |
| 127 | +2386 cents | 1,499.9 ms | 2,998.6 ms | 796 / 796 |

Never under the pitch at any point (lowest 0.00 cents). Along the knob: about 81 ms at 72, 120 ms at 80, 200 ms at 88, 0.53 s at 104, 0.9 s at 112, 1.6 s at 120.

| GLID | PTCH 0 to +12: 50 % (600 cents) | 90 % | 95 % | within 10 cents |
| --- | --- | --- | --- | --- |
| 1 | | | 10.2 ms | |
| 16 | 8 ms | 30 ms | 40 ms | 66 ms |
| 32 | 36 ms | 133 ms | 178 ms | 295 ms |
| 48 | 170 ms | 639 ms | 853 ms | 1,414 ms |
| 63 | 795 ms | 2,981 ms | 3,976 ms | 6,519 ms |

The glide is exponential in the ratio (as before), so it moves fastest at first and the last few cents take longest.

Tests restated, and why (the old expectations described the old curves):
- test_reference.py `test_a_trig_starts_the_dive_and_it_lands_on_the_pitch`: the start at GLID 96 is QMAX (was 96 << 16, q/4 = GLID), run for 1400 blocks (was 1200: the fall is now 338 ms); added: the fall in octaves a call is constant within 2 % and stays above the pitch until it lands.
- `test_the_fall_grows_with_glid`: 30-50 ms at 64, 250-700 ms at 96, 2.5-3.5 s at 127 (were 20-45 ms, 150-400 ms and 1-2 s).
- `test_the_lower_half_glides_over_the_old_range`, now `test_the_lower_half_spreads_its_glide_times`: GLID 0's step is exactly 1, the steps fall with every GLID value, no stretch of near-equal values, a +12 jump's 95 % at 7-14 ms at 1, 120-400 ms at 32 and 3-4.5 s at 63 (was: GLID 63 is GMIN and 32 is (1 - 2t)^3).
- `test_a_trig_every_frame_holds_the_top`: GLID 80's top is q/4 = $600000 (was 80 << 16).
- Added `test_the_dive_starts_an_octave_to_two_above`: q 2 at 64, 3 at 80, 3.97 at 96 and 127.
- verify.py unchanged: its trig test build still swaps the same two lines.

Results (11 December 2026, macOS, Python 3.12, same tools, dsp_gate.py 4c33a6ac):
- `python3 -B verify.py`: 73 [PASS] lines, none failed. Cycle meter at the dearest setting: SMTH 335.8, TIGHT 336.0, GRIT 336.1.
- `python3 -B test_reference.py`: 45/45.
- `python3 -B perf.py`: static 330; defaults 336.3 / 338.5 with a split; moving 337.1 / 339.6; dearest 336.1-336.5 / 338.8; the dive with a trig every frame 338.2 / 340.4; windows TIGHT 337.7 / 340.6; windows GRIT 337.1 / 339.2; freeze 336.6 / 338.8. Worst 340.6 (windows TIGHT, split 5). Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,355.5 and 1,348.8 of 3,120. perf:audit check passed and stamped.

Package (not on a unit): `pitchbox.mwrm` SHA-256 `46665a4c854effd04220bea618d9742b38d7292f49071958b78d4e0193c5ab80`, built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` (1721 DSP words, 3 relocations).

To check on the unit (not tested): GLID 1, 16, 32, 48 and 63 with PTCH turned between 0 and +12 (the slide grows from a blip to seconds); GLID 64, 96 and 127 on a track with trigs (each trig swoops down an octave in about 40 ms, two octaves in a third of a second, two octaves over 3 seconds, landing in tune); test:procedure steps 1-11 on this package.

### On the unit: package 46665a4c (11 December 2026, twin 117eb07f, A01 Part 1)

- **Test procedure:** steps 1-4 and 6-10 passed (587 s). Step 5 was not run, and steps 11 and 12 are still to do. All at once: six Pitchbox placed (CPU 732, core 1 631 / peak 647, core 0 772 / peak 803). Admission: empty admitted, longest frame 36.8 %; medium admitted, longest frame 87.7 %; 0 dropped, 0 stalls.
- **MAIN over the UR44, by the device session:** the default knobs (PTCH +12, MIX 64) were recorded against FX2 NONE with T1 unmuted and the crossfader on B. The spectral centroid was 3902 Hz against 3756 Hz, and the peaks moved: the effect is heard. A first recording matched the dry signal because T1 was muted on the unit.
- **The author's listen,** one 120 s trial on T1 FX2: "Sounds pretty cool with the new glide."

### The author's stage on 46665a4c (11 December 2026, flashed base ddb56b72)

Kept on the card with the other five new builds of the author's modules: one `device set … --accept`, 60 s, no crash, stall or skipped track, active set 8c9c7a7b. The author saved a Part, power-cycled and reported: "Everything survived power cycle".

## Step 11, by the device session (11 December 2026, twin 117eb07f)

Package 46665a4c, one 120 s trial on T1 FX2 of A01 Part 1, crossfader at B (`fader255`), T2-T8 muted, MAIN recorded over the UR44. Nothing kept; Part 1 reloaded afterwards. **Result: fault found, testing stopped.**

- **The fault: FDBK 127 does not freeze; the wet dies within about a second.** Defaults otherwise, MIX 127, PTCH -12 (knob at its bottom), pattern playing: FDBK turned to 127 at about 4.0 s. Half-second RMS went -20.0, then -28.7, -49.9, -64.2, -69.1 and -85.1 dBFS, and reached the floor (-95 dBFS) by about 7 s, before STOP at about 6.2 s. Bringing FDBK back to 0 with the transport stopped gave a -41.4 dBFS burst that decayed to the floor over about 3 s. Repeated at PTCH +3, still playing: FDBK 127 at about 2.5 s, then -21.9, -33.6, -70.7, -86.0 and -95.4 dBFS within 1.5 s, and silence held through STOP. The README (FDBK: "127 freezes ... the spiral keeps turning as a drone until FDBK comes down"; tutorial step 7) and the design note ("neither grows nor (at unison or downward) dies quickly") say otherwise. Material: the test loop, a drum loop at about -20 dBFS RMS. Not tried: a sustained note or pad.
- **Controls and screens:** the main page (PTCH, FINE, INTV, VOC2, FDBK, MIX) and the setup page (MODE shown as its value, TONE, WIDE, GLID, DTUN, DLY2) match the README. MODE steps SMTH, TIGHT, GRIT with a turn of 4; FDBK read 127, and PTCH read +3 after a turn of +48 from -12. The other knobs were not each turned before the fault stopped the run.
- **Audio:** the shift is heard. Spectral centroid: dry 2677 Hz; PTCH -12 at MIX 127, 1236 Hz; the defaults (PTCH +12, MIX 64), 3406 Hz. No runs of exact zeros and no repeated blocks in the takes.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Every control and screen against the README | pages, select knob | both pages, png; MODE, PTCH, FDBK, MIX turned | partly: names and layout pass; TONE, WIDE, GLID, DTUN, DLY2, FINE, INTV, VOC2 not turned (stopped at the fault) |
| MODE switched while playing | the mode fade, windows per pitch | SMTH, TIGHT, GRIT, SMTH every 3 s at the defaults, recorded | pass: no 2nd-difference spike above the dry take's own (worst 120x here against 110x dry), level steady (-21.6 to -18.9 dBFS) |
| FDBK 127 freeze, held through STOP | the new freeze | PTCH -12 and +3, MIX 127, FDBK 127 while playing, then STOP, then FDBK 0 | fail: see the fault |
| GLID glides and the trig dive | trig sync | | not run: stopped at the fault |
| Extreme knobs (FDBK 126, DLY2 127, PTCH +12 with VOC2 127) | the ring, the limits | | not run: stopped at the fault |
| Part reload with the effect picked | persistence | | not run: stopped at the fault |
| Two instances (T1 and T3 FX2) | an effect slot, the 15,426-word buffer | | not run: stopped at the fault |
| The trial ends | the loader | 120 s trial left to expire | pass: rolled back; no crash, stall, freeze or skipped track |
| Put back | the rollback | reload, then part-state read and inventory | pass: working = saved (ad9e3afe), inventory empty |

Screenshots and takes (scratchpad `s11/`): pb-main.png, pb-setup.png, pb-tight.png, pb-grit.png, pb-smth.png, pb-down.png, pb-fdbk127.png, pb-fdbk0.png, pb-p0.png; pb-mode.npy, pb-freeze.npy, pb-freeze2.npy, in /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/s11.

## The freeze holds the ring (11 December 2026): not yet on a unit

**What was wrong.** 46665a4c's freeze fed the shifted wet back into the ring at 0.999 while the input faded out. A loop that moves the pitch on every pass has no steady state: at PTCH -12 every pass moves the sound an octave down until it sits at DC, and at +3 or +12 it climbs into the top, where the interpolation and TONE take it, leaving DC again. DC is the one thing a pitch shift leaves where it is, so the loop kept it at 0.999. The output RMS held, but it was DC, which the UR44 does not pass, so the unit recorded the noise floor. When FDBK came down, the DC stepped away, and the recording showed that step as the -41 dBFS burst. The model's "0.3 dB over 2 s" for an octave-down freeze had measured that DC: its test froze a 220 Hz tone and summed the output's square, DC included. The quiet rule, F's fades, the mode fade and the light/full call rule were each ruled out in the model with the unit's 8-frame calls: the quiet rule never fired (the frozen output stayed loud), and F reached 1/2 as designed.

**Confirmed on the unit**, by the device session with 46665a4c, twin 117eb07f, A01 Part 1, T1 FX2, the drum loop playing, MIX 127, TONE at its default, MAIN over the UR44, in one 120 s trial. Nothing was kept, and Part 1 was reloaded afterwards with the inventory empty. These are half-second RMS readings in dBFS:
- **PTCH 0 (no spiral):** FDBK 127 at about 2.5 s. The level read -26.8, -27.7, -28.4, -29.0 … -34.6 over 8 s, held through STOP. The sound held, losing about 1.4 dB a second to TONE and the crossfades.
- **PTCH -12:** FDBK 127 at about 2.5 s. The level read -43.1, -59.0, -69.5, -79.2, then -93.6 (the floor) within 2 s while the pattern played. FDBK 0 after STOP gave a -43.6 dBFS burst.

So unison held and the spiral died, as the model's DC explanation predicts. Takes (scratchpad `pb11u/`): p0.npy, m12.npy, a.png (PTCH 0, MIX 127), c.png (PTCH -12).

**The fix.** At 127 the ring holds itself. Each write is now H x what that frame already holds, plus (1/2 - F) x the input, plus FDBK's feedback x (1 - H), with H = 2F (at most ONE) and the sum rounded (`macr`). At F = 1/2 the ring keeps its 7680 frames (174 ms) exactly. The 46 ms over which F rises crossfades the loop's seam. The voices go on playing the loop at their pitch, so PTCH, INTV, TONE, WIDE and MIX still shape it, but nothing spirals while frozen. The ring's writes are now rounded instead of truncated at every setting, so every render's digest changes, and verify holds the engine to the model bit for bit. Leaving 127 crossfades the input and the feedback back over 46 ms. The held loop then plays out within about a window, with no burst.

The cost went down. The frame's two held words are read in parallel with the input's multiply, and the input is read again from x:(r0) beside a compare. Each head reads its right pair's first word beside the left's mac, which saves a word a head. The new state word is $33 (H), inside the 114. The FZ blend's per-call work is gone.

**Freeze-hold figures**, from the model on the unit's case: a gapped drum loop (a kick on 1 and 3, noise on 2 and 4, hats on the eighths, exact zeros between), the unit's 8-frame calls, MIX 127, TONE 100, FDBK 127 from 0.5 s to 4.5 s, the pattern stopping at 2.5 s, then FDBK 0. Each cell is the sound's RMS in dBFS (the mean taken out) over half a second, starting at 0.7, 1.5, 2.5, 3.5 and 4.0 s:

| PTCH | 46665a4c's model | now |
|---|---|---|
| -12 | -45.9, -97.2, -96.6, -97.4, -97.8 (DC -50 dBFS left) | -32.9, -31.0, -31.8, -33.6, -31.8 (DC under -76) |
| 0 | -33.9, -37.3, -39.4, -40.9, -41.5 (about 2.7 dB a second down) | -32.9, -32.1, -32.1, -33.7, -32.1 |
| +3 | -43.5, -96.4, -104.7, -104.2, -104.3 | -33.9, -33.2, -33.2, -33.6, -34.0 |
| +12 | -75.7, -98.0, -98.1, -98.0, -99.2 | -33.2, -32.3, -32.3, -33.8, -32.4 |

Now the half-second figures ripple with the loop. Over four-loop windows they hold within the test's bounds: no rise of 0.3 dB, and no loss near 1 dB a second. After FDBK 0, the peak is -10.9 to -12.4 dBFS against -9.8 to -11.1 while held, so there is no burst. No step is larger than the held sound's own, and the output is exact silence within 0.3 s, since nothing comes in. In an earlier probe with a louder kick, the old model's -12 freeze held -15 dBFS of DC.

**Tests restated, because the fix makes them wrong:**
- `Freeze.test_the_freeze_sustains_with_no_input` froze from the first call, which now holds the empty ring. It also measured 0.1 s windows, shorter than the held loop. It now freezes while the tone plays and compares whole loops (N frames), allowing 0.3 dB over 1.1 s instead of 1.5 dB over 1.2 s.
- `Freeze.test_quiet_input_does_not_cut_a_held_freeze` checked that the feedback stayed at 0.99 or more and that the quiet flag was clear. The feedback is now 0 by design while held, and the quiet flag can be set in a held loop's silent stretches, where it touches nothing. The test now checks that H is full and that the last loop is as loud as the one before.

**Added:** `test_freeze.py`, `FreezeHolds.test_a_drum_loop_freezes_and_lets_go`, the unit's case above at PTCH -12, 0, +3 and +12. Over four-loop windows it checks the level, that nothing grows, at most 1 dB lost a second and that it is sound rather than DC (the mean under a tenth of the RMS). After FDBK 0 it checks that there is no peak or step above the held sound's and that the output is exact silence within 0.3 s. Run against 46665a4c's reference.py, it fails. It is a file of its own: it renders 20 s sample by sample (about 37 s), and test_reference.py with it took about 111 s, against the 120 s module:doctor gives a host test file. The model's primitives (s24, w56, lim, hi, ld, mac, mpy) are now single expressions, the same results (verify's 73 gates bit for bit) about a third faster.

**Results** (11 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host`, `dsp_gate.py` 4c33a6ac):
- `python3 -B verify.py`: 73 gates pass, including the freeze in and out with a MODE change while frozen, the 8-frame call shapes, and the tails ending in exact silence after a freeze. Cycle meter at the dearest setting: SMTH 333.1, TIGHT 333.3, GRIT 333.7.
- `python3 -B test_reference.py`: 45/45 in 76 s (2 restated as above); `python3 -B test_freeze.py`: 1/1 in 37 s (added).
- `python3 -B perf.py`: static 328 (was 330). Worst 338.7 (windows TIGHT, split 5; was 340.6), 1.08x SPRING REV. Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,348.0 and 1,341.2.
- `npm run perf:audit -- check sdk/drafts/pitchbox/evidence/performance.json --stamp`: record, cycles (4 x 328 = 1312 of 3120, 42 %; measured 338.7) and stress pass. The stock benchmark is 1.08x SPRING REV, justified in the record.

Package, not on a unit: `pitchbox.mwrm`, SHA-256 `45a8be460ed23d8be6527833a97cc407e74dd319cd8626a84dc17e7f3153dc8f`. Built with `npm run module:dev -- pitchbox --build-only --out <dir>/pitchbox.mwrm --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2`: 1706 DSP words, 3 relocations (scratchpad `pb11/`).

**Not yet on a unit:** the drum loop frozen at PTCH -12, 0, +3 and +12 and held through STOP. Also untested: FDBK coming down with and without the pattern, PTCH and INTV turned while frozen, a sustained pad, a MODE change while frozen, and steps 1-11 of the test procedure on this package.

## The freeze through silence (12 December 2026): the quiet rule waits for the freeze to let go

**Reported on the unit**, by the coordinator's device session. Package 45a8be46 passed steps 1-10 of the test procedure on twin 117eb07f: 680 s, 6 placed, medium longest frame 94.9 % (87.7 % on 46665a4c). In that session's takes (T1 FX2, the drum loop, MIX 127, FDBK 127 seen on screen) the freeze failed. At PTCH -12, frozen while playing, the level read -16.7 … -18.2, then -29.7, -65.3 and -83.9 about 2.5 s after the freeze. After STOP it read -99. At PTCH +12 it held about -17 for 4 s while playing, then after STOP read -79.9, -91.2, -96.4 and -98.9. FDBK back to 0 was silent. Takes: scratchpad `pb11-fz*.npy`, `pb11-release.npy`.

**What those takes show.** Correlation at a lag of 7680 samples (the ring's length) tells a held loop from live sound. A held loop repeats exactly; live sound does not.
- The -12 take after its fall: 0.75 to 0.92, so a held loop, but at about -70 dBFS.
- The +12 take while "frozen": -0.07 to 0.07, so live sound, not a held loop.
- The +12 take after STOP: 0.79, again a held loop near silence.
So in those takes the ring was held while it was nearly silent. The playing sound was not captured, whatever the input did afterwards. The cause has not been found. The engine matches the model bit for bit in dsp_host with the unit's 8-frame calls, unsplit and split at 3 and 5, a drum loop and then exact zeros. It holds the loop exactly, and its output repeats perfectly (correlation 1.00) both while the pattern plays and after.

**Unit trial by this session** (45a8be46, twin 117eb07f, one 120 s trial). Picked with `fader255`, then PTCH -12 (`encA-127`, screenshot d.png) and MIX 127. PLAY, FDBK 127 at about 2 s (`encE+127`, e.png), STOP at about 7 s, recorded 13 s. Then PTCH +12 the same way. Nothing kept; Part 1 reloaded. Takes: scratchpad `pb11u/n12.npy`, `pb11u/p12.npy`.
- **PTCH -12:** -16 to -18 dBFS while playing. After STOP it held at -20 to -21 for the 5 s recorded, with no decay.
- **PTCH +12:** -16 to -17 while playing. After STOP it held at -20 to -21 for the 5 s recorded, repeating at 7680 samples with correlation 1.00: the held ring, exactly. FDBK 0 at the end fell to -64 with no burst.

So on this trial the freeze held through exact silence at both pitches. While the pattern played, the output repeated only partly (correlation 0.2 to 0.3) and was about 3 dB louder than the held loop alone. The held loop does not change, so something else was in MAIN during the play. The likeliest source is the other tracks, if T2-T8 were not muted for this trial (not checked). Not explained: why the coordinator's takes held near-silence at -12 and never held at +12 while playing.

**The change anyway, as asked:** the quiet rule now fires only while F is 0. It needs the call's input silent, its wet under $40 and no freeze. So silence coming in never clears TONE's states or the feedback while FDBK is at 127, or while the freeze is still letting go. In 45a8be46 the rule could fire in a held loop's silent stretches. It only cleared TONE's states (near zero there) and the feedback (already 0 while held), and it never touched the ring. It is now closed off anyway. This costs 3 words in the full call only: the sample loop's figures are unchanged.

**Added:** `test_freeze_silence.py`, `FreezeThroughSilence.test_the_freeze_holds_through_exact_silence_at_every_pitch`. The model runs the unit's 8-frame calls, frozen on the snare while the loop plays, then 4 s of exact zeros, at PTCH -12, -7, 0, +3, +7 and +12. Over four-loop windows it checks: the level above -40 dBFS, no rise past 0.3 dB, no loss of a dB a second, sound rather than DC, the quiet flag never set while frozen, and F at 1/2 at the end. It has its own file because, with test_freeze.py, one file took 95 s against the doctor's 120 s.

**Results** (12 December 2026):
- `verify.py`: 73 gates pass. Meter SMTH 333.1, TIGHT 333.3, GRIT 333.7.
- `test_reference.py`: 45/45 (76 s). `test_freeze.py`: 1/1 (37 s). `test_freeze_silence.py`: 1/1 (56 s).
- `perf.py`: static 328, worst 338.7 (windows TIGHT, split 5). Stress: exit 0, peaks 1,348.0 and 1,341.2, no clobbers. All unchanged.
- `perf:audit --stamp`: passes.

Package, not on a unit: `pitchbox.mwrm`, SHA-256 `0326bb5a0fb118d5f88cc1f37a04d28478423674859253cb481ca81a43918780`, 1710 DSP words. Built with `--cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` (scratchpad `pb12/`).

**Still to do on a unit:** repeat the coordinator's takes with T2-T8 muted and the exact steps written down, to find what makes a freeze hold near-silence. Then the freeze at -12, 0, +3 and +12, held through STOP for 4 s or more.

### On the unit: package 0326bb5a (12 December 2026, twin 117eb07f, by the device session)

One 120 s trial on T1 FX2 of A01 Part 1, after a reload. Steps: `pick … fader255`, `encA-127` (PTCH -12), `encF+127` (MIX 127), then PLAY, FDBK 127 at about 2 s (`encE+127`; h.png shows FDBK 127), STOP at about 7 s, recorded for 13 s. Then the same at `encA+127` (PTCH +12). Nothing kept; Part 1 reloaded afterwards.
- **PTCH -12:** -17 dBFS while playing. After STOP it held at -21 dBFS for the 5 s recorded, with no decay.
- **PTCH +12:** -17 dBFS while playing. After STOP it held at -21 dBFS for 5 s, repeating every 7680 samples with correlation 1.00: the ring held exactly.
- **What else plays:** the freeze was set while the transport was stopped, so the ring held silence, then PLAY was pressed. MAIN read -19 dBFS while playing, with a spectral centroid of 229 Hz, against 2677 Hz for T1's dry drum loop. So other tracks of the Part are audible in this state (T2-T8 were not muted). That explains why the output repeated only partly (correlation about 0.2) while the pattern played, both here and in the coordinator's +12 take.
- **Mutes:** no png of the mutes. The base's screen capture does not show them, so the audio check above stands in for it.

Takes: scratchpad `pb11u/q-n12.npy`, `q-p12.npy`, `q-others.npy`; screens g.png, h.png. **Result:** the freeze holds through STOP at -12 and +12 on the unit. Not run on this package: 0 and +3, the test procedure, and the release burst check (45a8be46's FDBK 0 fell to -64 dBFS with no burst).

Not explained: in the coordinator's 45a8be46 takes the held ring was near-silent (-70 to -80 dBFS). They raised FDBK 2 s after PLAY, as this session did, and this session's takes of that package and of 0326bb5a held about -20 dBFS.

### Test procedure on package 0326bb5a (12 December 2026, twin 117eb07f, A01 Part 1)

Steps 1-4 and 6-10 passed (632 s). Step 5 was not run, and steps 11 and 12 are still to do. All at once: six Pitchbox placed (CPU 724, core 1 626 / peak 647, core 0 776 / peak 855). Admission: empty admitted, longest frame 37.2 %; medium admitted, longest frame 90 %; 0 dropped, 0 stalls. Not yet heard by the author.

### The author's listen and Keep, package 0326bb5a (12 December 2026, flashed base ddb56b72)

- **Trial:** 120 s on the flashed base. The author picked it on T1 FX2 and tried the freeze and GLID. Reported by the author: "Pitchbox sounds great."
- **Keep:** `npm run device -- set filterbox.mwrm,pitchbox.mwrm --seconds 60 --accept` (Filterbox f81bf30c, and Pitchbox 0326bb5a replacing 46665a4c). The 60 s trial logged no crash, stall, freeze or skipped track. The set was accepted: generation 3, active 461a5421, 21 modules installed. Step 12's power cycle is still to do.
- **Step 12, reported by the author (12 December 2026):** saved the Part, power-cycled, and both Pitchbox and Filterbox were still in the FX2 list afterwards: "saved, power cycled, both still there".
- **Step 12, reported by the author (12 December 2026):** saved the Part, power-cycled, and both Pitchbox and Filterbox were still in the FX2 list afterwards: "saved, power cycled, both still there".

## A smaller DSP program, bit for bit (14 December 2026)

At the developer's request (several of their effects side by side on T1-T4 met MEMORY FULL: the four tracks share one core's effect-code arena), the program is smaller with the sound unchanged: **1,710 to 1,461 words** (-249, -15 %), starting from the kept build 0326bb5a (rebuilt from 0ee0f9fe6 to the same SHA-256 first). `reference.py` is untouched; `gen_engine.py` writes the new `engine.asm`.

- **The mode tables, and one copy of each voice's pitch call (-147 together):** each MODE wrote 21 words from 21 immediates. Now each writes only its own words, the words SMTH and TIGHT share are written once, and one tail writes the windows' copies, half the middle window, 2^25 / L and the start phase P0 for both voices: the same values in the same words. The pitch section had two copies of each voice's call; now one (the first call runs voice 1 then voice 2, later calls one in turn, as before). The full call's store to $34 is gone: nothing read it.
- **One-word immediates (-58):** a long immediate becomes the chip's one-word form where it has one, the same value: a word whose low 16 bits are clear into x0-y1, a or b, 0-255 into an n register, 0-63 in cmp, add and sub (forms Drivebox, Filterbox, VOID and Ring SC run on units).
- **Four words placed under $40 (-9):** $4b, $5b, $5a and $63 (named only through r7, never walked by r1) trade places with $34 (now free), $36, $37 and $3c (`PLACE`). Still 114 words, X:(r7+$00..$71); init clears them all.
- **Loops and small things (-35):** GLID's five squarings, the dive's two and the splice's four-word match in `do` loops (-24); voice pointers set with two `lua` instead of three instructions (-3; forms shipped modules run: `lua (r1+1),r1`, `lua (r2+$30),r5`); one `bsr pbmd` for both MODE swaps and two knob reads stored straight from a1 (-8).
- **Cost (`perf.py`, dsp_host):** worst 338.7 to 338.6 executed instructions a sample (windows TIGHT, split 5), within the declared 341; with the unit's 8-frame calls 383.1 to 382.9. Static 328 to 325 words. Stress: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1347.3 and 1341.1 of 3120. `evidence/performance.json` re-measured and stamped (`perf:audit` passes).
- **Bit for bit:** `verify.py` 73/73 against `reference.py` (the same gates, its test builds' text substitutions still found); `test_reference.py` 45/45, `test_freeze.py` 1/1, `test_freeze_silence.py` 1/1. Every state access is an `x:(r7+$nn)` the state gate reads from the instruction itself (r1 walks only the voice blocks, as in 0326bb5a): the same 95 words, highest $71. Before/after renders of the kept build's engine (0326bb5a) against the new one in dsp_host, the same inputs, knob rows and words: 114 cases, 6,201,120 output samples, **every sample identical**: the defaults, the dearest, every knob at 0 and at 127 and each alone at 0, 1, 12, 24, 64, 126 and 127, in every MODE and one past the last; the dearest split at 7; a near-silent input; silence into a burst; the windows across every boundary; four moving patterns and the moving pattern at every split 1-15; the trig word at samples 0, 1, 5, 7 and 13 and without bit 15; the dive's fall on verify's VOC2-trig test build; a tempo word; LFO fraction bits on FINE, MIX and MODE; MODE changes and the freeze, split and not; 8-frame calls (split at 3, 5 and 7) and the a = 0 and garbage test builds; garbage state from five seeds; two instances on their own garbage-filled buffers; an FX1-sized slot; four instances over two cores; the 10 s tails at FDBK 126 and a 2 s freeze let go.
- `module:doctor -- --draft pitchbox` (Python 3.12): the experimental lines green, host tests and the performance stamp green; the open release lines are the listing's (catalog, sleeve, CPU price, packages), as before.
- **Package:** `npm run module:dev -- pitchbox --build-only --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2`: `pitchbox.mwrm`, SHA-256 `cdc466c592e7708f35367f3a2dd4523165612b77b3a4fee91944ea13ee30f99c` (DSP effect 10, 1,461 words, 6 relocations: the three new `do` loops' ends, as the three before). **Not run on a unit:** it sounds as 0326bb5a by construction, but the new placement and the new loops want the test procedure on the unit before it replaces the kept build.
- **Not done, would save more:** naming the state past $3f through a pointer such as r1 (about 57 words; state accesses verify.py's gate cannot read from the instructions); the two voices in the sample loop as one routine (about 95 words; about 10 more instructions a sample, past the declared 341); the knob reads as a routine (about 25 words; about 20 more instructions a full call).

### Test procedure on package cdc466c5, the shrink (14 December 2026, twin 117eb07f, A01 Part 1)

`npm run test:procedure -- pitchbox --package <scratchpad>/shrink2/pitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11` on revision 805cb1d89 (clean), package SHA-256 `cdc466c592e7708f35367f3a2dd4523165612b77b3a4fee91944ea13ee30f99c`, 607 s, on the developer's MKII: development twin 117eb07f RAM-booted from the flashed base ddb56b72, test project bank A, Part 1. Record: scratchpad `unit-pitchbox9b/`. **Result: passed on the unit.**

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no emulator session: left out with --no-emulator |
| 6 | Read the unit | passed |
| 7 | Scripted unit pass | passed |
| 8 | Soak | passed |
| 9 | Cost on the unit | passed |
| 10 | Put back | passed |
| 11 | Agent by hand | to do |
| 12 | Submitter's own stage | to do |

- **Self-test (step 7):** selftest passed; modules 1/1 intact, 1 with DSP effects; together 1/1 ran (last batch - - - - 0xa - - -), peaks CPU 69.5% T1-4 34.7% T5-8 50.2%; longest frame 380 us; card set 4, 0/1.
- **Alone (step 7):** PITCHBOX on FX2 alone: T1 peak 470 per mille of a frame, admitted in 119 ms, T5 peak 553 per mille of a frame, admitted in 119 ms.
- **All at once, playing (PITCHBOX, PITCHBOX, PITCHBOX, refused, PITCHBOX, PITCHBOX, PITCHBOX, refused): CPU 725, T1-4 peak 713, T5-8 peak 791** per mille.
- **Part switches: 12 of 12 ran their own effects within 3 s.**
- **Soak (step 8):** 2400 operations in 122 s, 0 pattern changes, health median 12 ms (p95 13, most 20), CPU peak 475 per mille; the trial's verdict: no crash, stall, freeze or skipped track logged during the trial. The soak's program changes moved no pattern (0 pattern changes, CPU peak 475 against about 950 in the soaks earlier that evening), so this soak did not load the unit with pattern switching.
- **Cost on the unit (step 9, T1 FX2, transport playing):** at rest frame +0, cpu -0.7; in use frame +0, cpu -0.1, DSP +12.5/-0.8 (peak +12.2/+27.5). Curve on T1 T3 T6 T7: +4.8, +-0.8, +-0.9, +-1.1 -> rest 0, first 4.8, each 0. Admission: empty admitted, longest frame 37.2 %, 0 dropped, 0 stalls; medium admitted, longest frame 86 %, 0 dropped, 0 stalls. The model (evidence/performance.json): 338.6 executed instructions a sample at its dearest, 10.9 % of a core's 3,120.
- **Earlier attempt:** `unit-pitchbox9/` (357 s): steps 1-7 passed; step 8's soak lost the USB link at operation 2322 of 2400 (121.1 s in, "the unit went away: [Errno 19] No such device"), so steps 9, 11 and 12 did not run; step 10 then read the twin still active (base 117eb07f), its inventory empty, and put Part 1 back (working = saved). No new crash or stall record was found afterwards. Record: scratchpad `unit-pitchbox9/`.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| an effect slot | FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays | - | not run: two instances with different settings on both FX slots, one edited while another plays, is step 11 by hand (step 7 only picked it everywhere at once) |
| persistence | saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it | - | not run: Part save, project reload and power cycle need the Keep and the power cycle, which are the author's (step 12) |
| the loader | install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open | - | not run: install, replace, remove and Undo by hand are step 11; nothing was kept |
| DSP code | DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides | - | not run: DSP FULL beside other modules on both cores is step 11 by hand |
| the USB link | USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect | - | not run: unplugging USB mid-transfer is step 11 by hand |
| load and admission | the pick at the 85 % line with the delays quiet and open; the guard counters while playing | - | not run: the pick at the 85 % line by hand is step 11 (step 9's admission readings are above) |

Not yet heard by the author; step 11 (agent by hand) to do, then the author's own stage (step 12). Nothing was kept: every trial rolled back.

### Test procedure on package cdc466c5, the shrink, soak rerun (15 December 2026, twin 117eb07f, A01 Part 1)

`npm run test:procedure -- pitchbox --package <scratchpad>/shrink2/pitchbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11` on revision aea20daf6 (clean), package SHA-256 `cdc466c592e7708f35367f3a2dd4523165612b77b3a4fee91944ea13ee30f99c`, 659 s, on the developer's MKII: development twin 117eb07f RAM-booted from the flashed base ddb56b72, test project bank A, Part 1. Record: scratchpad `unit-pitchbox15/`. **Result: passed on the unit.**

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no emulator session: left out with --no-emulator |
| 6 | Read the unit | passed |
| 7 | Scripted unit pass | passed |
| 8 | Soak | passed |
| 9 | Cost on the unit | passed |
| 10 | Put back | passed |
| 11 | Agent by hand | to do |
| 12 | Submitter's own stage | to do |

- **Self-test (step 7):** selftest passed; modules 1/1 intact, 1 with DSP effects; together 1/1 ran (last batch - - - - 0xa - - -), peaks CPU 70.3% T1-4 34.7% T5-8 54.6%; longest frame 403 us; card set 4, 0/1.
- **Alone (step 7):** PITCHBOX on FX2 alone: T1 peak 470 per mille of a frame, admitted in 116 ms, T5 peak 556 per mille of a frame, admitted in 116 ms.
- **All at once, playing (PITCHBOX, PITCHBOX, PITCHBOX, refused, PITCHBOX, PITCHBOX, PITCHBOX, refused): CPU 730, T1-4 peak 714, T5-8 peak 789** per mille.
- **Part switches: 12 of 12 ran their own effects within 3 s.**
- **Soak (step 8):** 2400 operations in 122 s, 299 pattern changes, health median 12 ms (p95 13, most 25), CPU peak 958 per mille; the trial's verdict: note the CPU at 90 % or more for 5.5 s, no fault logged.
- **Cost on the unit (step 9, T1 FX2, transport playing):** at rest frame +0, cpu -0.5; in use frame +0, cpu -0.5, DSP +13.1/+0 (peak +11.8/+0.3). Curve on T1 T3 T6 T7: +-0.2, +4.5, +-1.1, +-1.4 -> rest 0, first 4.5, each 0. Admission: empty admitted, longest frame 36.7 %, 0 dropped, 0 stalls; medium admitted, longest frame 86.5 %, 0 dropped, 0 stalls. The model (evidence/performance.json): 338.6 executed instructions a sample at its dearest, 10.9 % of a core's 3,120.
- **Earlier attempt:** `unit-pitchbox9b/` (14 December): passed steps 1-10, but its soak moved no pattern (0 pattern changes): the MIDI bridge had gone stale after a USB drop, so that soak did not load the unit with pattern switching. This run replaces it.
- **Earlier attempt:** `unit-pitchbox10/`: step 7 failed: "the queued change to bank 2 pattern 1 did not land within 20 s"; step 10 put Part 1 back.
- **Earlier attempt:** `unit-pitchbox11/`: passed steps 1-10, but its soak moved no pattern (0 pattern changes): the MIDI bridge had gone stale after a USB drop, so that soak did not load the unit with pattern switching.
- **Earlier attempt:** `unit-pitchbox12/`: step 7 failed: "pick:T1:FX2:DELAY: no answer from the unit within 20 s" (the USB link); step 10 put Part 1 back.
- **Earlier attempt:** `unit-pitchbox13/`: step 7 failed: the self-test said "a core over 90 % (Pitchbox)", T5-8 peak 99.3 % (50-55 % on the four runs before and on this run's self-test); step 10 put Part 1 back.
- **Earlier attempt:** `unit-pitchbox14/`: steps 1-7 passed; the soak lost the USB link at operation 707 of 2400 ("the unit went away: [Errno None] Other error") after 71 pattern changes; step 10 put Part 1 back.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| an effect slot | FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays | - | not run: two instances with different settings on both FX slots, one edited while another plays, is step 11 by hand (step 7 only picked it everywhere at once) |
| persistence | saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it | - | not run: Part save, project reload and power cycle need the Keep and the power cycle, which are the author's (step 12) |
| the loader | install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open | - | not run: install, replace, remove and Undo by hand are step 11; nothing was kept |
| DSP code | DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides | - | not run: DSP FULL beside other modules on both cores is step 11 by hand |
| the USB link | USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect | - | not run: unplugging USB mid-transfer is step 11 by hand |
| load and admission | the pick at the 85 % line with the delays quiet and open; the guard counters while playing | - | not run: the pick at the 85 % line by hand is step 11 (step 9's admission readings are above) |

Not yet heard by the author; step 11 (agent by hand) to do, then the author's own stage (step 12). Nothing was kept: every trial rolled back.

### Kept on the author's card, and the author's power cycle: package cdc466c5 (15 December 2026, flashed base ddb56b72)

At the author's word ("keep"), after the author's power cycle back to the flashed base ddb56b72: one `npm run device -- set … --seconds 60 --accept` of twelve approved builds together (Rustbox 4d47c8e5, Filterbox 52051445, Cyclebox 43054c7a, Grainbox 689231f7, Glitchbox 8f205801, Loopbox 57668e29, Shimmerbox 48750608, Fuzzbox 756c26df, Cassettebox a4c5887e, Pitchbox cdc466c5, Corruptbox ce37f155, Drivebox 7c5d22ba): 12 changes, 90,628 bytes; the 60 s trial logged no crash, stall, freeze or skipped track; accepted, generation 1, active set 4244ad14. `device inuse` lists Pitchbox kept. Reported by the author after a power cycle: "everything loads".

## Step 11, by the device session: package cdc466c5 (15 December 2026, twin 117eb07f)

Package cdc466c5 (SHA-256 `cdc466c5…0f99c`, the shrink), six 120 s trials on A01 Part 1 of the developer's MKII, development twin 117eb07f RAM-booted from the flashed base ddb56b72, the device session served from the local pick-fix lane (`pick:` falls back to the one unreadable chooser row, the trial effect, id 27; each pick confirmed in `ui` as PITCHBOX). Each pick followed a RELOAD and a pick of DELAY; crossfader at B (`fader255`); T2-T8 muted (mute word `fe00` read back after every trial), except in trial 6, which unmuted T3. MAIN recorded over the UR44 inputs 1-2. Nothing kept: every trial expired and rolled back, then STOP and a Part 1 RELOAD. The sources are T1's drum loop and T3's "Indus13 95". Neither has a clear note: T3's strongest peaks sit about 9.5 Hz apart, a buzz. So pitch is measured as the log-frequency shift that best matches a take's long-term spectrum to the dry take's, in eighth-semitone steps between 80 Hz and 8 kHz. That reads a whole-take shift, not a note's f0. Analogue takes: the numbers show level, spectrum and steps, not how it sounds. No USB drop in these six trials. **Result: pass, no fault found.**

- **Pages:** main PTCH, FINE, INTV, VOC2, FDBK, MIX; setup MODE (shown as its value), TONE, WIDE, GLID, DTUN, DLY2, as in the README; defaults read PTCH +12, FINE 64, INTV +7, VOC2 0, FDBK 0, MIX 64, MODE SMTH. Every knob was turned and read back on screen.
- **PTCH** (MIX 127, drum loop): +12 → shift +12.00 (match r 0.94), -12 → -12.00 (0.98), +3 → +3.00 (1.00), 0 → +0.00 (1.00). On T3 alone: +12.00, -12.00, +3.00 (r 0.97-1.00). A turn of +48 from -12 reads +3, and -10 from there reads 0.
- **FINE** (PTCH +12): 0 → +11.62, 127 → +12.62, against the README's ±50 cents at the measure's 1/8-semitone resolution.
- **INTV, VOC2** (PTCH +12, VOC2 127): INTV +7 → best match +7.0, INTV +12 → +12.1, INTV -12 → 0.0 (two voices an octave either side; one shift cannot match both). RMS -16.0 dBFS with VOC2 127, against -20.0 with voice 1 alone.
- **MIX:** 0 → -19.7 dBFS RMS, shift 0; 64 → -18.5; 127 → -20.0 (PTCH +12). MIX jumped (0, 127, 64, 127, 0) and swept in steps of 8 (0 → 127 → 0) while playing: no step 3x above its neighbourhood (below).
- **FDBK:** 80 → centroid 368 Hz, best match +12.25; 126 → centroid 668 Hz, best match +13.5, RMS -17.1 dBFS, against 278 Hz and +12.0 at 0: the spiral climbs with the pitch up.
- **MODE:** a turn of 4 steps SMTH → TIGHT → GRIT; one more stays at GRIT; -12 returns to SMTH. TIGHT and GRIT both shift +12.00.
- **TONE** (PTCH +12): 0 against 127, the share of power at 4-8 kHz is -42.0 against -28.7 dB, and at 8-16 kHz -46.2 against -28.8 dB.
- **WIDE** (VOC2 127, INTV +7): 127 → left +12.1 (voice 1), right +7.0 (voice 2); side against mid -1.5 dB, L/R correlation 0.17. At 0 these read -4.7 dB and 0.50; the dry loop reads -4.3 dB and 0.46.
- **DLY2, DTUN:** each read back 127 and played (RMS -16.1 and -15.9 dBFS with VOC2 127; shift +12.1). The delay time and the detune's drift were not measured.
- **Dropouts:** no runs of exact zeros, no repeated 64-sample blocks, and no 5 ms window under -60 dBFS while playing, in any take.

**The FDBK 127 freeze** (drum loop, MIX 127; PLAY, FDBK 127 about 2.2 s later, STOP about 4.3 s after that, recorded 12 s; then FDBK 0). The cells are half-second RMS in dBFS (mean removed), with the correlation against the same half second 7680 samples (one ring) earlier:

| PTCH | Playing, before the freeze | Frozen, playing | After STOP, 5 s | FDBK 0 |
|---|---|---|---|---|
| -12 | -20 to -22, corr -0.02 to 0.15 | -19.4 to -20.3 | -19.6 to -20.0 held; repeats exactly every 30720 samples (four rings, corr 1.00) | -42 in 0.1 s, -90 in 2 s, peak no higher than held (0.341) |
| +3 | -19.5 to -21.4 | -19.7 to -20.3 | -19.8 to -20.2 held; no exact repeat within 0.73 s (corr 0.30-0.45) | -47 in 0.1 s, -91 in 1.2 s, peak 0.355 against 0.365 held |
| 0 | -19.2 to -21.2 | -19.4 to -19.7, corr 1.00 | -19.4 to -19.7, corr 1.00 | -52 in 0.1 s, -92 in 1.7 s, peak equal to held |
| +12 | -19.3 to -21.5 | -18.9 to -19.4, corr 1.00 | -19.0 to -19.4, corr 1.00 | -41 in 0.1 s, -94 in 1.6 s, peak equal to held |

So at -12 and +3 the drum loop no longer dies (46665a4c's fault): the level holds within 1 dB for 9 s, through STOP. Screens with FDBK 127: t3-*-held.png.

**Steps and clicks.** The check takes every 1 ms block's largest one-sample second difference and compares it with the largest in the ±100 ms around it. On the dry loop the largest such ratio is 1.3x, with no blocks at 3x or more. Its sensitivity on this loop: a step of 0.05 full scale added to the dry take ranks top at 2.3x, and one of 0.02 at 1.6x. So a step under about 0.1 full scale would not reach 3x here. Results, with the largest ratio in each take:
- MODE switched 7 times while playing, every 1.6 s (PTCH +12, VOC2 127, MIX 127): 1.8x, 0 blocks at 3x+. Each switch shows the mode fade: 10 ms RMS dips to -40 to -60 dBFS for 20-40 ms.
- PTCH jumped while playing (turns of -127, +127, -48, +48, -127, +127 from +12): 1.4x. INTV jumped (turns of -127, +127, -60, +60, -127, +127 from +7): 1.4x. Values between the ends were not read on screen. MIX jumps and sweep: 1.3x.
- Freeze takes and their releases: at most 1.3x. GLID takes: at most 1.3x. Two instances, and T1 edited while T3 plays: 2.2x, against T3's own dry take at 2.1x.

**GLID** (drum loop, MIX 127, PTCH -1: a turn of -127 then +38 read -1, not 0). The pattern trigs T1 once every 2.53 s. Short-time shift in 93 ms windows:
- **96:** each trig starts about +22 above the pitch and lands on it (-1.0) about 0.3 s later. README: two octaves over about 340 ms.
- **127:** each trig starts +22.5 above, and the pitch falls about 8 semitones a second (+18.8 at 0.5 s, +3.2 at 2.45 s). The next trig at 2.53 s restarts it before it lands, as the README says a new trig does. README: two octaves over 3 s.
- **64:** not resolved. 23 ms windows show a fall from about +9 to +4 over 40 ms after a trig, but the dry take's kick shows spurious readings of the same size there. GLID 0's take holds -1.0 throughout.
- **Lower half, GLID 32:** -1 → -12 in about 0.2 s, and -12 → -1 in about 0.25 s. README: an octave in 180 ms.
- **Lower half, GLID 63:** -1 → -12 reached -11.0 about 4 s after the turn and -11.5 (95 %) at about 5 s. -12 → -1 reached 95 % in about 3.6 s. README: 4 s for an octave jump. The README's figures are for an upward jump; a downward glide is slower in cents (see "GLID glides further" above).

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Every control and screen against the README | the windows per pitch, the dive, MIX's law, the shrink's MODE tables | both pages png; every knob turned and read back; takes per control | pass: names, ranges and readbacks match; measured as above |
| PTCH -12 / +3 / +12 pitch | the windows per pitch | MIX 127, drum loop (T1) and T3 alone | pass: -12.00, +3.00, +12.00 on both; neither source has a clear note, so a note's f0 was not read |
| FDBK 127 freeze holds the ring | 46665a4c let a drum loop die at -12 and +3 | PTCH -12, +3, 0, +12: frozen while playing, through STOP, 5 s, then FDBK 0 | pass: held within 1 dB at all four; release with no burst |
| MIX crossfade | the new law | 0 / 64 / 127 takes; jumps and a sweep while playing | pass: no step; 0 shifts by 0.00 |
| MODE switched while playing | the mode fade, the shrink's one copy of the MODE swap | 7 switches in 13 s, recorded | pass: fades seen, largest step 1.8x (dry 1.3x) |
| PTCH and INTV jumped while playing | window changes at a splice | 6 jumps each, recorded | pass: 1.4x |
| GLID's dive on trigs | the trig word, the dive's loops in `do` | GLID 0, 64, 96, 127 on the pattern | pass at 96 and 127; 64 not resolved by the measure |
| GLID glide (lower half) | the squarings now a `do` loop | GLID 32 and 63, PTCH -1 ↔ -12 | pass: about 0.2 s and about 4-5 s |
| FX1 chooser | FX2-only; the README says an FX1-sized slot passes the track dry | `pick:T1:FX1:ZZZ` | FX1's chooser has no unreadable (trial) row: "No ZZZ in the FX1 chooser", so Pitchbox is not offered on FX1 (t6-fx1-setup.png). The README's "on an FX1-sized slot it passes the track dry" could not be tried by hand. Recorded, not edited |
| Two instances, one edited while the other plays | the 15,426-word buffer, both on core T1-4 | T1 FX2 (PTCH +12, MIX 127) and T3 FX2 (PTCH +3, MIX 127), both unmuted; T1's PTCH, VOC2 and MIX turned | pass: T1-4 core 576 / peak 589 per mille against 455 / 468 with one; no step |
| Both DSP cores | a second core | | not run: T5-T8 are muted in the test Part and no take covered core T5-8 |
| A trial that expires with a page open | the loader | all six trials expired with the main or setup page open | pass: rolled back; no crash, stall, freeze or skipped track; the twin's MISSING MODULES notice then (expected) |
| Persistence, Keep, replace, remove, Undo | the loader | | not run: no Keep or Part save in step 11; kept on the author's card earlier (above) |
| DSP FULL beside other modules; the pick at the 85 % line; USB unplugged | load, admission, the link | | not run: no other module in the trial; USB is not unplugged by the session |
| Put back | the rollback | STOP, RELOAD, `ui`, `inuse`, `inventory`, mute word | pass: part 1 stopped, T1 FX2 DELAY, nothing installed, inventory empty, mutes `fe00`; health stall count 2 throughout, unchanged |

Also seen: in trial 1, a turn of -127 on PTCH followed 300 ms later by +40 left PTCH at +12 (t1-fine64.png). The other -127 turns registered. So the takes labelled VOC2 and INTV ran at PTCH +12.

Screenshots and takes (scratchpad `s11e/pitchbox/`): t1-main-def.png, t1-setup-def.png, t1-mix0.png, t1-p12.png, t1-m12.png, t1-p3.png, t1-p0.png, t1-mix64.png, t1-fine0.png, t1-fine127.png, t1-voc127.png, t1-intvm12.png, t1-intvp12.png; t2-tone0.png, t2-tone127.png, t2-wide127.png, t2-wide0.png, t2-dly127.png, t2-dtun127.png, t2-fdbk80.png, t2-fdbk126.png, t2-tight.png, t2-grit.png, t2-past.png, t2-smth.png; t3-{m12,p3,p0,p12}-{set,held}.png; t4-main.png, t4-mix0.png; t5-p0.png, t5-g64.png, t5-g96.png, t5-g127.png, t5-g32.png, t5-g63.png; t6-fx1.png, t6-fx1-setup.png, t6-t1-main.png, t6-t3-mix0.png, t6-t3-p12.png, t6-t3-m12.png, t6-t3-p3.png, t6-t1-edited.png; t1-t6 preend and postend.png. Takes: t1-*.npy to t6-*.npy; scripts s11e/pb1-6.sh, the measures s11e/pbshift.py, pbtrack.py, pbfz.py, pbstep2.py, pbres.py.

## Main merged and cdc466c5 rebuilt for the review (22 December 2026): no unit

The owner asked (22 December 2026) for main merged, the code behind cdc466c5 pushed, the text to describe it, and the unit run held until the owner has read the new code. This section is software only; nothing here ran on a unit.

- **Merge:** `upstream/main` at c6ce27805 (base 0.8.10) merged into module/pitchbox, no conflicts; `modules:generate`, `licenses:generate` and `machines:generate` changed nothing.
- **Rebuilt, the same command as cdc466c5:** `npm run module:dev -- pitchbox --build-only --cycles 341 --cycles-kind executed --state 114 --buffer 15426 --slots fx2` on the merged tree: `pitchbox.mwrm`, SHA-256 `cdc466c592e7708f35367f3a2dd4523165612b77b3a4fee91944ea13ee30f99c`, byte for byte the package built from 805cb1d89 and tested from aea20daf6 (1,461 DSP words, 6 relocations). The commits after aea20daf6 changed only TESTING.md, README.md and the manifest's text, and nothing main brought in reaches the package. So steps 1-10 of 15 December stand for this source.
- **In dsp_host on the merged tree:** `verify.py` 73/73 (dsp_gate.py 4c33a6ac), `test_reference.py`, `test_freeze.py` and `test_freeze_silence.py` pass; `module:doctor -- --draft pitchbox` with the board off (`MODWERK_BOARD=off`): the experimental lines green, the performance stamp current.
- **The 15 December run folder** (procedure.json, price.json, procedure.md, unit-steps.json, soak.json, part-start.json and the package) is kept outside Git at `~/.modwerk/pitchbox-runs/2026-12-15-cdc466c5/` for `module:qualify` (procedure.json names the scratchpad path of the package; give it `--package` that folder's `pitchbox.mwrm`). Its step logs were already gone from the scratchpad.

### What MIX changed since the pull request's first version (70698b1d)

Both versions fade from the dry track to the shifted voices; what changed is the curve, the ends and the glide. With m the knob over 128 (MIX 127 snaps m to 1 in both):

| MIX | 70698b1d: dry 1 - m, wet m | cdc466c5: dry 1 - m², wet m (2 - m) |
|---|---|---|
| 0 | dry 1 LSB under full (1 - m from a full scale of 1 - 2^-23) | the dry track bit for bit (its gain is kept as K - 1, 0 here) |
| 32 | dry -2.5 dB, wet -12 dB | dry -0.6 dB, wet -7.2 dB |
| 64 | each -6 dB (1/2) | each -2.5 dB (3/4) |
| 96 | dry -12 dB, wet -2.5 dB | dry -7.2 dB, wet -0.6 dB |
| 127 | the wet alone | the wet alone (K - 1 is -1 exactly, so the dry cancels exactly) |

Musically: the old straight line dipped in the middle, since the shifted voices are not in phase with the dry track (about 3 dB less power at 64 than at either end). The new curve holds the middle full (each at 3/4: about +0.5 dB of power for uncorrelated sounds), brings the shifted voices in sooner and lets the dry go later. It is the law Glitchbox, Grainbox and Loopbox 0.2.0 use. Both glide the change over a call; the new dry gain lands exactly on its target. On the unit (cdc466c5, step 11, MAIN only) MIX 0, 64 and 127 read -19.7, -18.5 and -20.0 dBFS RMS on the drum loop at PTCH +12: the middle is no quieter than the ends.

### Edge cases for what is new, and where each stands

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| GLID's trig dive with trig splits | the trig is taken in the frame's last call; a split at the trig's sample must start the drop there and run the full call once | verify.py: a trig every frame at sample 0, 1, 7 and 13 split there, GLID 64-127; single trigs at GLID 64-127 unsplit and split 5 (a test build places single trigs) | passed in dsp_host, bit for bit with the model. On the unit: not run: waiting for the owner's code read (15 December's GLID takes on cdc466c5 had the pattern's trigs, splits not placed on purpose) |
| GLID's trig dive with several instances | each instance reads its own track's trig word and keeps its own ratio | verify.py runs two instances started together on their own buffers (not diving); dsp_host gives every instance the same trig word, so two diving instances on different tracks are not comparable there | not run: waiting for the owner's code read (on the unit: T1 and T3 with GLID on their upper half and different trigs, each dropping on its own track's trigs only) |
| FDBK to 127 and back down | the freeze crossfades the ring's writes in over 46 ms and out again; the quiet rule waits for it to let go | verify.py: FDBK 100 to 127 and out to 50, with VOC2, DLY2, TONE and a MODE change while frozen, unsplit and split 11; frozen 2 s then FDBK 60: the tail ends in exact silence; test_freeze.py and test_freeze_silence.py | passed in dsp_host. On the unit (cdc466c5, 15 December, base 0.8.5 twin, MAIN only): 127 then 0 at PTCH -12, +3, 0 and +12, released with no burst. 127 then back to a middle value (60, 100, 126) on the unit, and CUE: not run: waiting for the owner's code read |
| MIX at both ends | 0 must be the dry track exactly and 127 the shifted voices alone, under FDBK, the freeze and GLID | test_reference.py: MIX 0 bit for bit at the defaults, the dearest and FDBK 127 with GLID 100; MIX 127: K - 1 = -1 exactly and the dry cancels; verify.py: MIX swept 0-127-0 and with an LFO's fraction bits | passed in dsp_host. On the unit (cdc466c5, 15 December, MAIN only): MIX 0 shift 0.00, MIX 127 the shifted voices (shift +12.00). 0 and 127 recorded on MAIN and CUE: not run: waiting for the owner's code read |

### Left for the final package, after the owner's code read

If the final package is still cdc466c5: step 11 with MAIN and CUE recorded (the rows above among its edge cases), both screenshots, the Keep, a Part save and reload, and a power cycle, each record naming the base it ran on (main is at base 0.8.10; steps 1-10 and the first step 11 ran on base 0.8.5's development twin 117eb07f). Any other package: the whole procedure.
