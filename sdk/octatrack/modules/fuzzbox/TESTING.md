# Fuzzbox testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.2.2: the same sound for fewer DSP cycles (26 December 2026)

Everything up to the unit table ran on a Mac, in the DSP emulator and the chip's cycle model. The sections after it are the record of 0.1.0 to 0.2.1.

| SUST, the dearest mode | 0.2.1 | 0.2.2 |
|---|---:|---:|
| Executed instructions a sample, a MODE change in a block with a trig split | 283.7 | 195.5 |
| The same without a split | 274.3 | 184.9 |
| Cycles a sample in the chip model, a MODE change in a block with a trig split | 450.8 | 254.9 |
| Knobs at rest, no split | 429.1 | 230.6 |
| Program words on each core | 476 | 457 |

Worst instructions of the other modes: OCTV 187.6, CLIP 169.9, VINT 169.4 (267.5, 238.2, 237.7). In the model: 246.2, 234.7, 233.8 cycles. No knob and no signal changes the cost. The model is `sdk/cycle-scan/interlock_scan.py`. The state block is 80 words an instance, as before; some of its words moved.

For the package: `npm run module:dev -- fuzzbox --build-only --cycles 196 --cycles-kind executed --state 80 --slots both --buffer 0`. Booked at 7/4 that is 343 cycles, and eight copies on a core 2,744 of the 3,120 T5-T8 have for effects.

What changed in `engine.asm`:

- The sample loop is ordered anew: loads, stores and copies ride on the arithmetic, and the waits between an address or accumulator write and its use are mostly gone.
- At W = 1/2 the curve c + (c - c^3)/2 is a shift instead of a product. SUST's second stage goes to quarter scale in the same step, 3/8 c - 1/8 c^3. The dropped low bits fall the same way, so every word is the same.
- SPUT's dead zone is one `max` instead of two conditional clears and a sum.
- The follower's peak is found with `maxm` and kept with its sign; its size is taken once a call.
- OCTV has its own middle without the bias it never used.

`reference.py` is unchanged. On this engine:

- `python3 -B verify.py`: every gate passes, bit for bit the model. New gates: a trig split at each position 1-15 in each mode with the knobs moving; eight instances on core 0, then on core 1, each with its own knobs, mode, split and junk in its state, under the write guard; address registers, offsets and modifiers left odd by another effect before `init` and before `proc`. The seventh of eight on one core is left out of the comparison: dsp_host writes a word of its own into it, and 0.2.1's engine differs from the model there too. The product gate now takes every operand order the assembler encodes signed, not `x0,y1` alone; it still compares each product with the disassembly.
- Against 0.2.1's own `engine.asm`: 25 cases (each mode at the defaults, dearest, swept, swept with a split, SPUT 127 on a decay; MODE changes; two instances; junk before init) and 1,200 random runs (one to eight instances on both cores, knobs moving every 1 to 40 blocks or at 0, 64 and 127, splits 0-15, silence to full scale, four kinds of junk): every sample the same. A second comparison, written apart from the first, ran 2,050 instances on both cores: one to five splits a block, the effect started again while playing, another effect run in its block, odd registers before every call. Every sample was the same, and no word outside the 80 of its state changed.
- `python3 -B test_reference.py`: 19 of 19. The test that looks for each constant in the source also accepts a one-word load of its top byte.
- `python3 -B perf.py`: the figures above; stress with eight instances on one core, then on the other: exit 0, no stray write, no clobber, peak 1,531.8 instructions a sample on either core.

Instruction forms: every instruction, with its parallel move and registers, is in the OS's own DSP code or in a released package's. None is new. One, `mpy x0,y1,a x:(r1)+n1,x1`, is only in Resonator 0.1.3.

Not done: listening.

### Test procedure: fuzzbox 0.2.2-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `a0d6c0063b87d839ab6a5dfb271b84799042a658981e9ac2ecc9753d9b75e574`. `npm run test:procedure -- fuzzbox --package public/octatrack-modules/fuzzbox/0.2.2-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.2.2, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 54 % on T1-T4 and 61 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (fuzzbox and shatter) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.2.1, two takes of each | closest pair of bars 114.2 dB below the signal; two takes of the old version: 113.8 dB; no gap, no skipped frame |
| A Part set up with 0.2.1 and still in memory when 0.2.2 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.2.1; a power cycle with it installed; an MKI | not tested |

## 0.2.0-experimental (5 December 2026)

What changed: VOL follows the track's level (a peak follower scales it, so 64 stays about the dry level from quiet to loud tracks); a fourth voicing, OCTV (a full-wave rectifier into one stage, an octave up); SPUT on setup knob C, slot 8 (a dead zone before the gain, relative to the track's level, so decays break up); SUST's band-limit narrows from 9 kHz to 3.5 kHz as DIST rises (it was a fixed 7 kHz); VOL now runs before the DC blocker. The author chose all four improvements and heard them on 0ba6f459 (below). SPUT sits in slot 8, not 7: 0.1.0 left slot 7 to its donor, stock DARK REV, whose default there is 64 (read from the live descriptor on the twin, 5 December), so every Part saved with 0.1.0 holds 64 in slot 7 and would have opened with sputter on. The donor's slot 8 default is 0.

### In dsp_host

macOS, Octabam's `dsp_asm` and `dsp_host`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passes. Bit for bit against `reference.py` in all four modes at the defaults and the dearest setting, every knob (SPUT included) swept in each mode, MODE changed through all four while playing, with and without a trig split every block, the level follower on a loud stretch then a quiet one in each mode, SPUT 127 on a decaying tone in OCTV, a Part saved with 0.1.0 (slot 7 holding the donor's 64) giving the same output as SPUT 0, a trig split every block in SUST and OCTV, a knob word with an LFO's fraction bits, MODE words with SPUT's byte and the low byte set, garbage state before init, two seeds, two instances. Exact silence in and after a burst in every mode at the defaults, the dearest setting (SPUT 127) and every knob at 0.
- `python3 -B test_reference.py`: 19 of 19 (the earlier tests in all four modes, plus: a Part saved with 0.1.0 (slot 7 at the donor's 64) sounds the same as SPUT 0; VOL 64 within 3 dB of the dry track at -14 and -6 dBFS in every mode; the follower takes over half a second to fall by half; SUST's band-limit narrows with DIST; SPUT 0 leaves a decay whole and SPUT 127 silences most of its last quarter; OCTV puts more than twice SUST's or VINT's energy at the octave; OCTV's high-pass starts clean at every swap).
- Level against the dry track at the defaults, the model on a 110 Hz tone (0.1.0 in brackets): -14 dBFS SUST +0.0 (-14.6), VINT -0.1 (-8.4), CLIP -0.1 (-8.7), OCTV -0.2; -6 dBFS SUST +0.0 (-22.5), VINT +0.1 (-16.2), CLIP +0.2 (-16.3), OCTV +0.4. A quiet track (-26 dBFS) keeps 0.1.0's level (the makeup's floor).
- `python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`: static 343 words; measured unsplit SUST 337.9, OCTV 304.5, VINT and CLIP 270.3-270.4; worst 349.8 (SUST, a split of 1 frame); stress clean (eight instances, per-core peaks 1,389.4 and 1,372.6, 0 clobbers, 0 stray writes). 1.11x SPRING REV (314.19), 1.06x DJ EQ (330.94); 0.1.0 was 310.1.
- `npm run fx:audit` (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`, the dearest setting: DIST, TONE, VOL, MIX and SPUT at 127):

| Mode | Idle | DC alone / under a tone | Aliasing, 1.1 / 2.7 / 5.3 / 9.1 kHz at -12 dBFS |
|---|---|---|---|
| SUST | digital silence | none / -76.3 dBFS | -20.1 / -12.4 / -9.1 / -4.8 dBc |
| VINT | digital silence | none / -66.8 dBFS | -21.6 / -16.5 / -12.6 / -7.0 dBc |
| CLIP | digital silence | none / -65.7 dBFS | -21.2 / -16.4 / -11.4 dBc / (the tone is above CLIP's band at TONE 127 and DIST 127) |
| OCTV | digital silence | none / -64.1 dBFS | not meaningful: OCTV's output has almost no energy at the input's frequency, which the audit measures against |

- Idle and DC pass in every mode. Aliasing exceeds the audit's -60 dBc default, as 0.1.0's did; SUST's at 1.1 kHz is about 6 dB lower than 0.1.0's (-14.4 dBc), from the narrower band-limit at full DIST.
- At VOL 127 on these tones the wet signal reaches full scale and is limited there in every mode (thousands of samples a tone): VOL 127 is about 24 dB above the dry level, and the follower now brings loud input up to that. Below about VOL 80 on a loud track it stays under full scale.

### On the unit

The author's 2-minute RAM trial of 0ba6f459 (5 December, the twin, T1 FX1, the defaults to start): "Sounds great".

Priced with `npm run device:price -- --write --curve T1,T3,T6,T7` on the same build: 0 % of a frame at rest and in use; curve rest 0, first 0.2, each 0; empty and medium patterns admitted.

### Test procedure: fuzzbox 0.2.0-experimental, 2026-12-05

Build: revision `ac988dd9dae7`, package `fuzzbox.mwrm` SHA-256 `0ba6f4594466f020796d442a363c12d11b274c97c0baf37e3984ad32cbe87ef7`. `npm run test:procedure -- fuzzbox --package <run>/../fuzzbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 583 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure fuzzbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- fuzzbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../fuzzbox.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A02, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../fuzzbox.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../fuzzbox.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on 0ba6f459, Fuzzbox on T1 FX1, T2 FX2 and T5 FX1 at once (both slots, both cores) while the pattern played: the defaults; MODE stepped SUST, VINT, CLIP, OCTV quickly; SPUT 0 to 127 on OCTV and back; every main knob at 127 on SUST. Health after each: 0 stalls, 0 errors, no crash, CPU 720-733. After STOP: stall none recorded; the late-entry guard waited 7 entries (longest 3.5 us). The setup page shows OCTV on knob A and SPUT on knob C (127 at full). The sound not judged here (the author's stage). STOP, Part reloaded (working = saved), the trial rolled back | `device try`, `pick:`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | hand-octv.png, hand-sput.png, hand-main127.png |
| 12 | Submitter's own stage | unit | passed, as reported by jrs1717 (5 December 2026): on the flashed base ddb56b72, `device try 0ba6f459 --seconds 60 --accept` (no crash, stall, freeze or skipped track; 22 kept modules, Fuzzbox replaced in place); the scratch project saved with 0.1.0 (T2 FX1, VINT, DIST 100) opened under 0.2.0 with MODE VINT and SPUT 0; Fuzzbox picked with MODE and SPUT changed, the Part saved, a power cycle: "Vint, sput 0, everything survived" | `device try --accept` |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX1 and FX2, both cores | the follower and SPUT add per-call work | step 7; step 11 (T1 FX1, T2 FX2, T5 FX1 at once) | passed: seven placed at once, CPU 730, core 1 peak 885, core 0 peak 847 per mille, the eighth refused for budget; no crash, stall or dropped frame |
| The frame-cost curve, playing | per-call work runs on the frame | step 9 and `device:price --write --curve T1,T3,T6,T7` | passed: rest 0, first 0.2, each 0; the medium pattern admitted (longest frame 92.6 %) |
| MODE into and out of OCTV while playing | OCTV's high-pass must start clean | step 11; verify.py with and without trig splits | passed: no stall or crash; clicks are the author's to hear |
| SPUT 0 to 127 and back | the dead zone at the extremes | step 11 on OCTV | passed: no stall or crash |
| A Part saved with 0.1.0 | 0.1.0 left slot 7 to its donor DARK REV, whose default there is 64 | the live descriptor read on the twin (slot 7 = 64, slots 8-11 = 0); SPUT moved to slot 8; verify.py renders slot 7 at 64 bit for bit and the same as SPUT 0 | passed in dsp_host, and on the unit: the author's scratch project saved with 0.1.0 opened under 0.2.0 with MODE VINT and SPUT 0 |
| The follower, loud then quiet | the makeup must fall back without jumps | verify.py, each mode | passed in dsp_host; heard at the author's stage |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 0ba6f4594466, MKII, OS 1.40C, development twin 117eb07f of base ddb56b72, test:procedure steps 6 to 11; the developer's stage passed (Keep, a Part saved with 0.1.0 opened with SPUT 0, Part save, power cycle).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## 0.1.0-experimental

### In dsp_host (no firmware, no unit)

30 November 2026, macOS, Octabam f7d7290's `dsp_asm` and `dsp_host` (`npm run upstream:tools`, `make setup-mac`), `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: 33 of 33 gates passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`, no `mpysu`), no label is a prefix of another, state stays inside X:(r7+$00..$4f). Bit for bit against `reference.py` in all three modes at the defaults and the dearest setting, every knob swept over its range in each mode, MODE changed while playing (the fade and the swap, and a change back before the fade ends), a 5-frame trig split every block, a knob word and a MODE word carrying an LFO's fraction bits, garbage state before init, state from two seeds, two instances with their own knobs and modes. Exact silence out for silence in, in every mode at the defaults, the dearest setting and every knob at 0; a burst's tail ends in exact silence in every mode.
- `python3 -B test_reference.py`: 12 of 12 passed (constants against their formulas, the model's silence, tails, harmonic distortion rising with DIST, VOL's fourth-power taper, MIX 0 within 1 LSB of dry, TONE brightening).
- Cycle meter at the dearest setting, executed instructions a sample: SUST 300.8, VINT 233.1, CLIP 233.1 (re-run after every change; 33 of 33 each time).

### On the unit

30 November 2026, the author's Octatrack (OS 1.40C, Modwerk base ddb56b72, 24 kept modules), each build tried as a RAM trial with `npm run module:dev -- fuzzbox --socket /tmp/modwerk-share.sock --cycles 301 --cycles-kind executed --state 80 --buffer 0` through `npm run device -- serve --share`, rolled back after each (inventory read before and after: the same 24 modules).

- The draft builder's placeholder of 600 modeled cycles was refused at verify (loader refusal 6, `RUNTIME_CYCLES`, as TEST_PROCEDURE.md step 3 says); with the measured 301 executed cycles and 80 state words it installed (handle 26) and ran.
- Listening, reported by the author (not observed by the agent): aliasing at high DIST acceptable by ear; no clicks on knob moves, MODE changes or Part and pattern changes; after tuning, VOL 64 level with the dry track, VINT and CLIP distinct, every mode good. The tuning, in order: VOL squared to fourth-power taper (VOL 32 had matched dry), VINT low cut 40 to 130 to 80 Hz (boomy, then thin), linear DIST gain curve for more crunch, VINT more bias and CLIP a harder knee and 350 Hz low cut (the two sounded alike), VINT's 5 kHz band-limit back and bias 0.4 (muddy at 3.2 kHz and 0.45). The last build heard is commit 5e973eaf.
- The agent saw FX1: Fuzzbox on the unit's screen (USB screenshot) with DIST, TONE, VOL and MIX.
- The test procedure ran afterwards on a development twin: below.

### Test procedure on the unit

30 November 2026, the author's Octatrack (OS 1.40C), RAM-booted on development twin `117eb07f` of base `ddb56b72`, built from this checkout (`build_core.py --dev` with the beta flags) and the author's own OS 1.40C file. Two beta flags were left out because the development build did not fit a flash slot with them (853,044 and 852,360 bytes against 851,712): `--usb-input` and `--stream-channel`; Fuzzbox uses neither, and the guide's own twin set leaves both out. Test bank: scratch project "Mang112 95", bank A, Part 1, patterns A01-A04 as TEST_PROCEDURE.md asks, PROG CH RECV and TRANSP RECV on, AUTO channel 11; the soak's USB MIDI through `scripts/octatrack-midi-bridge.py`.

#### Test procedure: fuzzbox 0.1.0, 2026-11-30

Build: revision `705d7620edd3`, package `fuzzbox.mwrm` SHA-256 `091ab5ac90a10cf5a19b560a208fc7368e4482e666be706de34f855d7e7609ae`. `npm run test:procedure -- fuzzbox --package PKG --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --scene 'Mang112 95 bank A, Part 1, stopped (test bank)' --price-base 'twin 117eb07f of ddb56b72 (no usb-input, no stream-channel)' --out procedure`, 528 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft fuzzbox` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A04: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out RECORD/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry RECORD/device-test.md PKG` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A04: transport stopped, back on A04 from A02, Part 1 on A04 reloaded; working = saved | `node scripts/device.mjs try PKG --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log RECORD/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start RECORD/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out RECORD/price.json --scene 'Mang112 95 bank A, Part 1, stopped (test bank)' --write --base 'twin 117eb07f of ddb56b72 (no usb-input, no stream-channel)' --curve T1,T3,T6,T7 PKG` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A04: back on A04 from A01; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start RECORD/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | done: see "By hand" below |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### The release evidence: the shipped package, 1 December 2026

The record above tested the development build 091ab5ac under the version string 0.1.0. The qualification record comes from a run on the package that ships at 0.1.0-experimental: `npm run test:procedure -- fuzzbox --package fuzzbox.mwrm` with the package `octatrack:module-packages` built for the listed module (SHA-256 091ab5ac90a10cf5a19b560a208fc7368e4482e666be706de34f855d7e7609ae, the same bytes as that development build), revision 5d837b32 with a clean tree, the same twin, test bank and soak settings. Steps 1, 3, 4 and 6-10 passed; 2 and 5 not run as above.

- device:test: self-test passed; FUZZBOX on FX2 alone of T1 and T5, admitted in 118 and 117 ms; seven at once while playing, the eighth refused; 12 of 12 Part switches; inventory the same at the end.
- device:price: at rest +0 points of the frame interrupt, CPU +0; in use +0, DSP of T1-T4 +9.7; curve on T1, T3, T6, T7 -2.6, -1.2, -2.9, -1.1 (all within the scene's noise): first 0, each 0, rest 3.8; the empty pattern admitted (longest frame 38 %) and the medium one (96.4 %), no dropped renders, no stalls.
- `npm run module:qualify -- fuzzbox --procedure DIR --base TEXT --tester jrs1717 --model MKII --write` wrote tests.qualification from this run; every drafted sentence was edited by hand.
- Earlier runs, not the evidence: on 1 December the same procedure passed twice on a build whose header named it "FUZZBOX" (75af7ff6, the code identical, six name bytes different), once on an uncommitted tree and once at b17383267 (curve first 2.5, each 1.6).

#### Scripted unit pass (step 7)

Command: `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry RECORD/device-test.md PKG`

- Package `fuzzbox.mwrm`, Fuzzbox, SHA-256 `091ab5ac90a10cf5a19b560a208fc7368e4482e666be706de34f855d7e7609ae`
- Installed as a trial in RAM and rolled back at the end: nothing was kept
- Self-test with the package installed: selftest passed; modules 1/1 intact, 1 with DSP effects; together 1/1 ran (last batch - - - - 0x1a - - -), peaks CPU 52% T1-4 37.5% T5-8 50%; longest frame 402 us; card set 4, 0/1
- FUZZBOX on FX2 alone: T1 peak 486 per mille of a frame, admitted in 116 ms, T5 peak 541 per mille of a frame, admitted in 117 ms
- All at once, playing (FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, refused): CPU 516, T1-4 peak 807, T5-8 peak 735 per mille
- Part switches: 12 of 12 ran their own effects within 3 s
- Crash test: not run
- Inventory at the end: the same as before the run
- Result: passed

Left for the developer at the unit: listening (how it sounds and plays, timing by ear), MIDI, scenes and recording, the module beside the other modules installed on the unit, the Keep, the power cycle and what survives it.

#### Cost on the unit (step 9)

`device:price` on the twin, scene "Mang112 95 bank A, Part 1": at rest -0.1 points of the frame interrupt and +0.1 of the CPU meter; in use on T1 +0 frame, +0.3 CPU, DSP +9.5 % of its core (peak +10.9). Instance curve on T1, T3, T6, T7: first 0.1, each 0.1. Admission: the empty pattern admitted (longest frame 37.1 %), the medium pattern admitted (longest frame 88.4 %), no dropped renders, no stalls. `evidence/cpu-price.json` and `evidence/frame-cost.json` hold the readings. The soak's verdict noted the CPU at 90 % or more for 1.5 s with no fault logged.

#### By hand (step 11)

Three 120-s trials of the same package, driven by the agent through the twin's development requests (`scripts/device-send.py`), screenshots with `png:`:

- T1 FX1: FUZZBOX is in the FX1 SETUP list after the stock effects; its SETUP page shows MODE on knob A as a three-position switch named by its word. One encoder detent does not move it; about four step it, SUST to VINT to CLIP, the word and the switch following (stock behaviour for setup values, OCTATRACK_DRIVING.md). The main page shows DIST, TONE, VOL and MIX (seen during the listening trials).
- Two instances, T1 FX1 and T5 FX2 (both DSP cores), playing pattern A04, T1's MODE turned through all three and back while T5's instance played: `health` after it 0 stalls, 0 errors, no crash record.
- A trial that ended while T1's Part named Fuzzbox: T1's FX1 ran nothing afterwards (the effect map read 00), no fault; the Part reload at the end put back FILTER and DELAY on every track.
- `pick:` reported "not admitted within 5 s" twice on a stopped, trigless T1 while the Part already named the effect: the live slot changes at the track's next trig (OCTATRACK_DRIVING.md), so the pick timed out waiting; the SETUP page showed Fuzzbox and its MODE worked.
- MAIN and CUE over USB: not run. The recorder needs USB audio out, which comes from the USB Audio module, and the twin ran no modules.
- Put back: Part 1 on A04 reloaded, working = saved; inventory empty, as before; health 0 stalls, 0 errors.

#### Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX1 and FX2, both DSP cores | a new effect slot user | device:test on FX2 of T1 and T5; by hand FX1 of T1 beside FX2 of T5 | pass |
| Eight instances at once | DSP and CPU admission | device:test, all at once while playing | pass: seven admitted, the eighth refused cleanly (CPU FULL), no fault |
| MODE changed on one instance while another plays | the fade and the constant swap run on the DSP while playing | by hand, T1 FX1 MODE through all three and back with T5 FX2 playing; `health` | pass |
| MODE select reached by the panel | a three-value select on page-2 slot 6 | by hand, SETUP page knob A, screenshots | pass (about four detents a step) |
| A trial that ends while a Part names the effect | the missing-module fallback | by hand, the trial ran out with T1 FX1 on Fuzzbox | pass: T1 ran nothing, no fault |
| Part switches with it on several tracks | stale state between Parts | device:test, 12 Part switches | pass |
| A soak of program changes, transport, knobs and scenes | load and state under fast changes | the procedure's soak, 120 s | pass (CPU 90 % or more for 1.5 s noted, no fault) |
| LFO on DIST and on MODE | an LFO leaves fraction bits in the knob word | not run on the unit: no LFO setup in the scripted steps; `verify.py` renders a knob word and a MODE word with an LFO's fraction bits bit for bit | not run on the unit |
| Saved in a Part, then a project save and a power cycle | persistence | the author's stage 2, below: kept set of 25, Part and project saved, power cycle | pass (reported by the author; the restore observed by the agent) |

For the pull request: Tested on a unit: package 091ab5ac90a1, Octatrack OS 1.40C on development twin 117eb07f of base ddb56b72, test:procedure steps 6, 7, 8, 9, 10 passed and step 11 by hand; the developer's stage: listening, Keep and power cycle done (below).

### The author's stage (stage 2)

30 November 2026, the author's Octatrack on its flashed base ddb56b72 (OS 1.40C), package SHA-256 091ab5ac90a1 (source 705d7620, the build the procedure ran):

- Observed by the agent: a whole-set trial that added Fuzzbox to the 24 kept modules ran with no crash, stall, freeze or skipped track and rolled back; then the same set kept (`npm run device -- set PKG --accept`, the author's request): card set 7, 25 modules saved and live.
- Reported by the author: Fuzzbox picked on T2 FX1 of the scratch project's A01 with DIST 100, TONE 30, VOL 64, MIX 100 and MODE VINT, the Part and the project saved, the unit power-cycled; afterwards FX1 was still Fuzzbox with those values and MODE, and it sounded the same.
- Observed by the agent after that power cycle: base ddb56b72, 25 modules restored from the card (card set 1, 25 saved, 25 live), Fuzzbox among them (handle 26).
- Not done: the release run `npm run device:qualify -- --keeps-ok` (it Keeps each install and removal) and Fuzzbox removed while a saved Part still names it.

### Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

### Sound quality

`npm run fx:audit` on renders from `dsp_host` of the final build (`python3 -B verify.py --fx-audit PLAN RENDERS --mode N`, the dearest setting: DIST, TONE, VOL and MIX at 127), 1 December 2026, in all three modes.

| Mode | Idle | DC alone / under a tone | Aliasing, 1.1 / 2.7 / 5.3 / 9.1 kHz at -12 dBFS | at -1 dBFS | Samples on the store limit |
|---|---|---|---|---|---|
| SUST | digital silence | none / -89.3 dBFS | -14.4 / -12.4 / -9.2 / -6.8 dBc | -14.4 / -12.4 / -9.2 / -6.8 dBc | 1,242-4,014 a tone up to 5.3 kHz |
| VINT | digital silence | none / -64.2 dBFS | -24.6 / -16.6 / -12.1 / -7.8 dBc | -19.8 / -14.8 / -11.0 / -7.0 dBc | none |
| CLIP | digital silence | none / -67.1 dBFS | -21.4 / -15.1 / -11.5 / -7.9 dBc | -18.3 / -13.6 / -10.3 / -7.0 dBc | none |

- DC and idle pass in every mode.
- Aliasing exceeds the audit's -60 dBc default in every mode: a fuzz driven this hard turns a tone into a near-square wave whose harmonics fold back at 44.1 kHz. A float prototype found 2x oversampling worth only 7-9 dB for about +80-100 instructions a sample, and cheaper changes 0-6 dB; the author heard it on the unit and judged it acceptable, so none was added. The figures are recorded here and in the README.
- SUST at VOL 127 (12 dB above the dry level) reaches full scale, and its tone blend overshoots on a tone's edges, so the final store limits those samples: the store saturates, it does not wrap. It is the effect's top output level; at VOL 64 nothing reaches the limit.

### Performance

`npm run perf:audit -- check evidence/performance.json --stamp` (the numbers from `python3 -B perf.py`, 1 December 2026):

```
✓ record          dsp record for fuzzbox@0.1.0-experimental
✓ cycles          4 x 301 = 1204 of 3120 per sample per core (39%), measured 310.1 per instance
✓ stock benchmark 310.1 vs LO-FI 290.06 (1.07x); the dearest stock effect is 330.94
✓ stress          4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang
```

Measured unsplit: SUST 300.80, VINT and CLIP 233.10; worst 310.10 with a trig split of 1 frame. Stress: eight instances, four a core, every parameter word changing every block, splits of 1-15 frames, `-guard` and `-dirty`: exit 0, 0 clobbers, 0 stray writes, per-core peaks 1,233.6 and 1,216.3. The stock figures are LOFI2's record on the same stock image (evidence/performance.json says how).

## 0.2.1: the cost pass (6 December 2026)

At the developer's request (their sets ran out of DSP room with several of their effects at once), the engine was made cheaper: first bit-exact with 0.2.0 (a shorter clamped cubic, one-pole filters that drop a reload, one-mac glides, the follower's peak once a sample, VINT, CLIP and OCTV sharing one channel routine, all state at one-word offsets), then two intended trades: the band-limit and the two tone filters keep a 24-bit state instead of 48-bit (all above 500 Hz; the output differs from 0.2.0's by about -70 dB relative in SUST at full DIST and -80 to -112 dB elsewhere), and SUST's stage 1 is no longer halved before the x20 stage (stage 2's input moves by at most 10 LSB). DSP code 857 to 538 words; perf.py worst 349.8 to 281.6 executed instructions a sample. verify.py bit for bit against the updated reference.py, test_reference.py 19 pass, perf.py's stress run clobbers 0 and stray 0; evidence/performance.json re-measured and stamped. Not yet run on a unit: the test procedure comes next. The developer waived their listening stage for this build ("I'll accept each listen and keep with out listening").

### 0.2.1 on the unit

### Test procedure: fuzzbox 0.2.1-experimental, 2026-12-06

Build: revision `d071fc1b2b70`, package `0.2.1-experimental.mwrm` SHA-256 `0ddbf0c53adb611f2157c66023cfcd7e6b10f9baecc8fad5e344eeea5cef5654`. `npm run test:procedure -- fuzzbox --package /Users/jasonstephenson/modwerk/.claude/worktrees/fuzzbox-021/public/octatrack-modules/fuzzbox/0.2.1-experimental.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 588 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure fuzzbox` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- fuzzbox` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md /Users/jasonstephenson/modwerk/.claude/worktrees/fuzzbox-021/public/octatrack-modules/fuzzbox/0.2.1-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: transport stopped, back on A01 from A04, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try /Users/jasonstephenson/modwerk/.claude/worktrees/fuzzbox-021/public/octatrack-modules/fuzzbox/0.2.1-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /Users/jasonstephenson/modwerk/.claude/worktrees/fuzzbox-021/public/octatrack-modules/fuzzbox/0.2.1-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | not run on 0ddbf0c5: the procedure's scripted pass covered the knob sweeps and Part switches with seven instances; the controls by hand and MAIN/CUE over USB were done on 0ba6f459 (above), whose controls and screens are unchanged |  |  |
| 12 | Submitter's own stage | unit | in part (6 December 2026): kept on the flashed base ddb56b72 with the author's OK (`device try 0ddbf0c5 --seconds 60 --accept`: no crash, stall, freeze or skipped track; the kept set stayed 24, Fuzzbox replaced in place). Listening waived by the author ("I'll accept each listen and keep without listening"). Later power cycles of the flashed base brought the kept set back each time, but Fuzzbox itself was not saved in a Part and power-cycled on this build | `device try --accept` |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Seven instances, both cores | the cost pass's new code on the dispatcher, which dsp_host does not model | step 7 | passed: seven placed at once while playing, core peaks 649 and 692 per mille, no failure |
| Part switches with it placed | instances started again in one frame | step 7 | passed |
| The frame-cost curve | the per-call work | step 9 `device:price --curve` | passed: first 3.4, each 0; empty and medium patterns admitted |
| Replacing 0.2.0 on the card | the Keep replaces a kept module in place | step 12, the Keep | passed: accepted, the kept set stayed 24 |
| Persistence of the knob bytes | a Part saved with it, reload, power cycle | not run on 0ddbf0c5 | not run; done on 0.2.0 ("everything survived"); the knob layout is unchanged |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 0ddbf0c53adb, MKII, OS 1.40C (development twin 117eb07f of base ddb56b72), test:procedure steps 6-10; the developer's stage in part (kept on the flashed base; listening waived; no Part save and power cycle with it on this build).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").


### The author's stage on 0ddbf0c5 (8 December 2026)

8 December 2026, the author's MKII on their flashed base ddb56b72 (OS 1.40C): package 0ddbf0c5 (Fuzzbox 0.2.1) kept together with the author's other newest builds (Fuzzbox 0ddbf0c5, Glitchbox 26d589fa, Grainbox c744381c, Loopbox 2283bdc8) in one `npm run device -- set … --seconds 60 --accept`: no crash, stall, freeze or skipped track logged; the card still held its 20 modules, the four replaced in place. Then, as reported by jrs1717: Part saved, power cycle, "everything survived". A listen on this exact build was not reported (the author waived it on 6 December 2026).

## A smaller DSP program, bit for bit (14 December 2026)

At the developer's request (several of their effects on T1-T4 met MEMORY FULL: the four tracks share one core's code arena), the program is smaller with the sound unchanged: **538 to 476 words** (-62, -12 %). `reference.py` is untouched.

- **One channel routine (-59 words with the loop):** the input high-pass, band-limit and SPUT front is written once and ends in `jmp (r3)` (the form MIDIVERB ships) to SUST's two stages or VINT, CLIP and OCTV's one; SUST's middle runs on into the shared VOL, DC blocker and MIX tail, the one-stage middle branches to it. One sample loop instead of two; proc picks r3 (`move #>label,r3`, as Airwindows Chorus picks r2) where it picked the loop.
- **Short immediates (-3):** `#$7f`, `#$01`, `#$7e` where the long word only filled the top byte. The constants test_reference.py checks in `#>` form keep it.
- **Cost (`perf.py`, dsp_host):** worst 281.6 to 283.7 executed instructions a sample (+0.7 %; SUST, a split of 1 frame, one `jmp` a channel), within the declared 301; SUST unsplit 272.2 to 274.3, VINT 224.1 to 228.2, CLIP 224.6 to 228.8, OCTV 253.9 to 258.1. Static 271 to 272 (perf.py's static count now follows the one channel routine). Stress: exit 0, 0 clobbers, 0 stray writes. `evidence/performance.json` re-measured and stamped.
- **Bit for bit:** `verify.py` every gate passes against `reference.py`; `test_reference.py` 19/19. Before/after renders of the kept build's engine (package 0ddbf0c5, rebuilt first from this branch: same SHA-256) against the new one in dsp_host on the same inputs and knob rows: 54 cases, 1,204,224 output samples, **every sample identical**: the defaults and the dearest in each MODE, every knob at 0 and 127, each knob alone at 0, 1, 64, 126 and 127, the dearest split at 7, a near-silent input, silence into a burst, four moving patterns (every knob swept and jumped, MODE through all four and one past), the moving pattern at every split 1-15, garbage state, two instances, four instances over two cores.
- **Package:** `npm run module:dev -- fuzzbox --build-only`: SHA-256 `756c26df539bcc61ab9b0a4db1b11fcb7e4ef5dc35d1fb33e8a9b1a42c133fe8` (module e2b0ff5e, DSP effect 10, 476 words). **Not run on a unit:** it sounds as 0ddbf0c5 by construction, but the new code's placement and the `jmp (r3)` dispatch want the test procedure on the unit before it replaces the kept build. `module:doctor` stays red on the qualification hash and the committed package's fingerprint until then.
- **Not done:** the six glides as a DO loop (about 22 words) would write their runs through r4, which verify.py's state gate cannot see; they stay six r7-displaced glides.

### Test procedure on package 756c26df, the shrink (14 December 2026, twin 117eb07f, A01 Part 1)

`npm run test:procedure -- fuzzbox --package <scratchpad>/shrink2/fuzzbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11` on revision 55bf5e597 (clean), package SHA-256 `756c26df539bcc61ab9b0a4db1b11fcb7e4ef5dc35d1fb33e8a9b1a42c133fe8`, 555 s, on the developer's MKII: development twin 117eb07f RAM-booted from the flashed base ddb56b72, test project bank A, Part 1. Record: scratchpad `unit-fuzzbox9b/`. **Result: passed on the unit.**

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | passed |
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

- **Self-test (step 7):** selftest passed; modules 1/1 intact, 1 with DSP effects; together 1/1 ran (last batch - - - - 0xa - - -), peaks CPU 70.9% T1-4 34.6% T5-8 52.6%; longest frame 380 us; card set 4, 0/1.
- **Alone (step 7):** FUZZBOX on FX2 alone: T1 peak 442 per mille of a frame, admitted in 118 ms, T5 peak 525 per mille of a frame, admitted in 118 ms.
- **All at once, playing (FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, refused): CPU 732, T1-4 peak 729, T5-8 peak 718** per mille.
- **Part switches: 12 of 12 ran their own effects within 3 s.**
- **Soak (step 8):** 2400 operations in 122 s, 0 pattern changes, health median 12 ms (p95 13, most 18), CPU peak 460 per mille; the trial's verdict: no crash, stall, freeze or skipped track logged during the trial. The soak's program changes moved no pattern (0 pattern changes, CPU peak 460 against about 950 in the soaks earlier that evening), so this soak did not load the unit with pattern switching.
- **Cost on the unit (step 9, T1 FX2, transport playing):** at rest frame +0, cpu -0.4; in use frame +0, cpu +0.1, DSP +9.1/+0.3 (peak +9.8/+0.1). Curve on T1 T3 T6 T7: +-0.9, +-6.5, +-0.6, +-7.8 -> rest 5.9, first 0, each 0. Admission: empty admitted, longest frame 37.2 %, 0 dropped, 0 stalls; medium admitted, longest frame 91.1 %, 0 dropped, 0 stalls. The model (evidence/performance.json): 283.7 executed instructions a sample at its dearest, 9.1 % of a core's 3,120.
- **Earlier attempt:** `unit-fuzzbox9/` (revision 353218c1f, 36 s): step 1 failed: `module:doctor --procedure` said "package fingerprint: the committed packages were built from different module code"; the packages had not yet been rebuilt and imported. Nothing reached the unit.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| an effect slot | FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays | - | not run: two instances with different settings on both FX slots, one edited while another plays, is step 11 by hand (step 7 only picked it everywhere at once) |
| memory | the module pool nearly full; a delay buffer next to it; the largest set it can join | - | not run: beside other modules on the same core (MEMORY FULL) is step 11 by hand or the author's set |
| persistence | saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it | - | not run: Part save, project reload and power cycle need the Keep and the power cycle, which are the author's (step 12) |
| the loader | install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open | - | not run: install, replace, remove and Undo by hand are step 11; nothing was kept |
| DSP code | DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides | - | not run: DSP FULL beside other modules on both cores is step 11 by hand |
| the USB link | USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect | - | not run: unplugging USB mid-transfer is step 11 by hand |
| load and admission | the pick at the 85 % line with the delays quiet and open; the guard counters while playing | - | not run: the pick at the 85 % line by hand is step 11 (step 9's admission readings are above) |

Not yet heard by the author; step 11 (agent by hand) to do, then the author's own stage (step 12). Nothing was kept: every trial rolled back.

### Test procedure on package 756c26df, the shrink, soak rerun (15 December 2026, twin 117eb07f, A01 Part 1)

`npm run test:procedure -- fuzzbox --package <scratchpad>/shrink2/fuzzbox.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11` on revision 43af2e783 (clean), package SHA-256 `756c26df539bcc61ab9b0a4db1b11fcb7e4ef5dc35d1fb33e8a9b1a42c133fe8`, 585 s, on the developer's MKII: development twin 117eb07f RAM-booted from the flashed base ddb56b72, test project bank A, Part 1. Record: scratchpad `unit-fuzzbox12/`. **Result: passed on the unit.**

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed |
| 2 | Beside every other module | passed |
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

- **Self-test (step 7):** selftest passed; modules 1/1 intact, 1 with DSP effects; together 1/1 ran (last batch - - - - 0xa - - -), peaks CPU 70.5% T1-4 34.6% T5-8 51.7%; longest frame 379 us; card set 4, 0/1.
- **Alone (step 7):** FUZZBOX on FX2 alone: T1 peak 442 per mille of a frame, admitted in 117 ms, T5 peak 521 per mille of a frame, admitted in 117 ms.
- **All at once, playing (FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, FUZZBOX, refused): CPU 731, T1-4 peak 729, T5-8 peak 718** per mille.
- **Part switches: 12 of 12 ran their own effects within 3 s.**
- **Soak (step 8):** 2400 operations in 122.1 s, 274 pattern changes, health median 12 ms (p95 14, most 55), CPU peak 957 per mille; the trial's verdict: note the CPU at 90 % or more for 3.5 s, no fault logged.
- **Cost on the unit (step 9, T1 FX2, transport playing):** at rest frame -0.1, cpu -0.4; in use frame -0.1, cpu -0.2, DSP +9.4/+0 (peak +9.7/+6.3). Curve on T1 T3 T6 T7: +-3.5, +-4.2, +0.9, +-4.9 -> rest 4.2, first 0.9, each 0.9. Admission: empty admitted, longest frame 37.4 %, 0 dropped, 0 stalls; medium admitted, longest frame 87.8 %, 0 dropped, 0 stalls. The model (evidence/performance.json): 283.7 executed instructions a sample at its dearest, 9.1 % of a core's 3,120.
- **Earlier attempt:** `unit-fuzzbox9b/` (14 December): passed steps 1-10, but its soak moved no pattern (0 pattern changes): the MIDI bridge had gone stale after a USB drop, so that soak did not load the unit with pattern switching. This run replaces it.
- **Earlier attempt:** `unit-fuzzbox10/`: step 1 failed: the module's host test `test_reference.py` timed out on the computer (`spawnSync ... ETIMEDOUT`); nothing reached the unit.
- **Earlier attempt:** `unit-fuzzbox11/`: passed steps 1-10, but its soak moved no pattern (0 pattern changes): the MIDI bridge had gone stale after a USB drop, so that soak did not load the unit with pattern switching.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| an effect slot | FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays | - | not run: two instances with different settings on both FX slots, one edited while another plays, is step 11 by hand (step 7 only picked it everywhere at once) |
| memory | the module pool nearly full; a delay buffer next to it; the largest set it can join | - | not run: beside other modules on the same core (MEMORY FULL) is step 11 by hand or the author's set |
| persistence | saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it | - | not run: Part save, project reload and power cycle need the Keep and the power cycle, which are the author's (step 12) |
| the loader | install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open | - | not run: install, replace, remove and Undo by hand are step 11; nothing was kept |
| DSP code | DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides | - | not run: DSP FULL beside other modules on both cores is step 11 by hand |
| the USB link | USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect | - | not run: unplugging USB mid-transfer is step 11 by hand |
| load and admission | the pick at the 85 % line with the delays quiet and open; the guard counters while playing | - | not run: the pick at the 85 % line by hand is step 11 (step 9's admission readings are above) |

Not yet heard by the author; step 11 (agent by hand) to do, then the author's own stage (step 12). Nothing was kept: every trial rolled back.

### Kept on the author's card, and the author's power cycle: package 756c26df (15 December 2026, flashed base ddb56b72)

At the author's word ("keep"), after the author's power cycle back to the flashed base ddb56b72: one `npm run device -- set … --seconds 60 --accept` of twelve approved builds together (Rustbox 4d47c8e5, Filterbox 52051445, Cyclebox 43054c7a, Grainbox 689231f7, Glitchbox 8f205801, Loopbox 57668e29, Shimmerbox 48750608, Fuzzbox 756c26df, Cassettebox a4c5887e, Pitchbox cdc466c5, Corruptbox ce37f155, Drivebox 7c5d22ba): 12 changes, 90,628 bytes; the 60 s trial logged no crash, stall, freeze or skipped track; accepted, generation 1, active set 4244ad14. `device inuse` lists Fuzzbox kept. Reported by the author after a power cycle: "everything loads".

### Step 11, agent by hand: package 756c26df, the shrink (15 December 2026, twin 117eb07f, A01 Part 1)

Three 120 s trials of package 756c26df (SHA-256 `756c26df539bcc61…`, the file the procedure ran and the author kept) on T1 of A01 Part 1, development twin 117eb07f RAM-booted from the flashed base ddb56b72, by the device session. The crossfader was at B (`fader255`) and MAIN was recorded over the UR44 (CUE not recorded). The source was the Part's own drum loop on T1, which restarts on the track's trig every 2.526 s (95 BPM); T2-T8 muted. Every pick used a name no stock row fits (`pick:T1:FX2:ZZZ`, `pick:T1:FX1:ZZZ`), which takes the pickfix fallback ("picked the one unreadable effect, id 6"); `ui` read Fuzzbox on the slot each time before any take. Nothing was kept. After every trial: STOP and a Part 1 RELOAD, `ui` read part 1 stopped. A "step" is a one-sample second difference standing well above the largest other within 100 ms (the fuzzed drum hits themselves stand 0.8-1.3x). No USB drop in any trial. **Result: pass. No fault found.**

- **Controls and screens:** the main page (DIST, TONE, VOL, MIX, defaults 64, 64, 64, 127) and the setup page (MODE on knob A, shown as its value word with a switch icon, SPUT on knob C) match the README, on FX2 and on FX1 (FUZZBOX last in both SETUP lists). Every turn read back as turned: DIST 0, 127, 64; TONE 0, 127, 64; VOL 0, 127, 64; MIX 0, 64, 127; SPUT 64, 127, 0; MODE SUST, VINT, CLIP, OCTV (held at OCTV past the end), back to SUST, one value a turn of 4.
- **Levels at VOL 64, the defaults otherwise (4 s takes, playing; the README: "64 sounds about as loud as the dry track"):** the dry track (MIX 0) -19.8 dBFS RMS (loud parts -18.9, peak 0.428); SUST -16.0 (-15.5, 0.407), VINT -16.9 (-16.8), CLIP -17.2 (-16.5), OCTV -19.2 (-18.3). So 0.6 to 3.8 dB above the dry by RMS, with the crest factor down from 12.4 dB to 6.0-8.2 dB (the fuzz's flattening). How loud that sounds is the author's to judge. The level moves with TONE in SUST: at VOL 64, TONE 0 -9.6 dBFS (+6.5 dB on TONE 64; the 700 Hz low-pass keeps the bass), TONE 127 -18.8; in the MODE switch take at TONE 0, SUST ran about 7-10 dB louder than VINT, CLIP and OCTV. The README's level claim is about the track's level, not TONE; noted for the author.
- **Spectral centroid of the mono sum (the same takes):** dry 172 Hz; SUST 557, VINT 271, CLIP 395, OCTV 512. DIST 0 352 Hz and 1.4 % of the power above 3 kHz, DIST 127 538 Hz and 3.6 %, at -16.5 and -15.8 dBFS (VOL keeps the level within 1 dB across DIST). TONE (SUST) 0 223 Hz, 64 556 Hz, 127 3,477 Hz with 36.5 % above 3 kHz. MIX 64 387 Hz at -17.9 dBFS, between the dry and the fuzz.
- **VOL 0 and 127:** VOL 0 -95.9 dBFS, the recording's floor (the fuzz silenced; MIX 127). VOL 127 -2.0 dBFS, peak 1.000, 30 % of the samples at 0.99 of full scale or more: flat-topped at full scale, as the README says ("limited at full scale"); whether the flat tops are the unit's limit or the interface's input could not be told apart from this take.
- **SPUT (5 ms windows of the mono sum; the dry loop has 0 % below -60 dBFS):** SUST SPUT 0 -16.1 dBFS, 0 % of windows below -60 dBFS; SPUT 64 -16.6, 1.3 %, longest 40 ms; SPUT 127 -19.6, 6.8 %, longest 130 ms. VINT SPUT 0 -17.9, 0 %; SPUT 127 -23.0, 7.0 %, longest 140 ms. The quiet stretches between and after hits become silence as SPUT rises, which is the gating the README describes; "the same at any track level" was not run (the track's level was not changed).
- **Dropouts:** no exact-zero run inside sound and no repeated 64-sample block in any take of the three trials, except VOL 127's six repeated blocks, which are runs held at full scale. No isolated step in any take (largest 1.3x its neighbourhood).
- **MODE switched while playing (T1 FX1, MIX 127, TONE 0 so a click would stand above the dark fuzz; 14 s, SUST to VINT, CLIP, OCTV and back to SUST, one turn every 1.9 s):** no second difference in the take stands more than 1.1x its 100 ms neighbourhood, and the largest within 0.5 s of each switch is 0.13-1.9x the take's 99.9th percentile (the largest, 1.9x, as SUST comes back louder). The level changes at each switch (SUST to VINT: -12 to -20 dBFS within 0.1 s). The README's 40 ms fade could not be told apart from the drum loop's own gaps in 2 ms windows; what the take shows is the absence of an isolated step. By ear is the author's.
- **FX1 and FX2:** both offered, as the README says ("FX1 or FX2"): `pick:T1:FX1:ZZZ` ran it in 120 ms; FX1 alone, defaults, -16.1 dBFS, centroid 568 Hz (as FX2's SUST: -16.0, 557 Hz).
- **Two instances, one on FX1 and one on FX2 of T1 (FX1 SUST defaults into FX2 CLIP, DIST 100, TONE 94), one edited while both play:** `ui` read Fuzzbox on both slots; `stats` cpu 713, T1-4 457/371 (one instance: cpu 681-684, T1-4 430/440); a 4 s take -17.8 dBFS. FX1's DIST, TONE and MIX turned and its MODE moved two values while both played (8 s): -16.7 dBFS, no step (largest 1.2x its neighbourhood), no drop. `stats` then cpu 719, T1-4 434/444; `health` 0 stalls, 0 errors, no crash record.
- **A trial that expires with a page open:** trial 1 with T1 FX2's setup page open, trial 2 with its main page open, trial 3 with T1 FX1's main page open and Fuzzbox on both of T1's slots, all playing. Each rolled back on time ("no crash, stall, freeze or skipped track logged during the trial"), the twin then showed its MISSING MODULES notice (FUZZBOX, bank A Part 1 T1 FX2; LOFI2 on bank B, from the author's saved Parts) until the RELOAD, after which T1 read FILTER / DELAY.
- **Put back:** STOP, Part 1 RELOAD: `ui` part 1 stopped, T1 FILTER / DELAY; `inventory` nothing installed; `inuse` empty; `health` 0 stalls, 0 errors, crash record 0, stall record count still 2 (as before the trials); `diaglog` logged no new incident in this boot but its once-every-five-minutes CPU readings. Working against saved not read: the only reader (`octatrack-part-state.mjs read`) saves the Part, and this session never saves one.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Every control and screen against the README | the code-size pass (one channel routine, `jmp (r3)`) | both pages on FX2 and FX1, each knob turned, png | pass |
| Each MODE sounds through the new dispatch | proc picks the middle by `jmp (r3)` | SUST, VINT, CLIP, OCTV recorded at VOL 64 | pass: four different spectra (centroid 271-557 Hz against the dry 172 Hz), no dropout |
| Levels at VOL 64 near the dry | the README's level claim | each MODE against MIX 0 | 0.6-3.8 dB above the dry by RMS, the crest factor 4-6 dB lower; SUST at TONE 0 6.5 dB above TONE 64 (for the author) |
| SPUT 0 against 127 | the shared front holds SPUT | SUST 0/64/127, VINT 0/127 | pass: 0 % to 7 % of 5 ms windows below -60 dBFS, gaps up to 140 ms |
| DIST, TONE, VOL, MIX extremes | the knob words through the shared tail | each recorded | pass: DIST and TONE move the spectrum as described, VOL 0 silent, VOL 127 at full scale, MIX 64 between |
| MODE switched while playing | the fade and the swap of r3 | six switches on FX1 in 14 s, TONE 0, recorded | pass: no isolated step (at most 1.1x its neighbourhood) |
| FX1 and FX2 | the README says either | picked on T1 FX1 and on T1 FX2 | pass: offered and running on both |
| Two instances, FX1 and FX2, one edited while both play | an effect slot; two r3 states | T1 FX1 SUST into T1 FX2 CLIP, FX1 edited, recorded, stats | pass: cpu 713-719, no drop, no step |
| A trial that expires with a page open | the loader | setup page (trial 1), main page (2), FX1 main page with two instances (3) | pass: rolled back, verdict clean; MISSING MODULES until the RELOAD |
| Put back | the rollback | STOP, RELOAD, ui, inventory, inuse, health | pass |
| Both DSP cores by choice; eight instances; DSP FULL beside other modules | | | not run: one sounding track (T1, core 1); the tools cannot pick a core; step 7 placed seven at once on both cores |
| SPUT at different track levels | the README: "the same at any track level" | | not run: the track's level was not changed |
| USB unplugged mid-transfer | | | not run by hand; no USB drop happened in these trials |
| Saved in a Part, project reload, power cycle | persistence | | not run here: the author kept this build and power-cycled ("everything loads", 15 December) |

Screenshots and takes, in /private/tmp/claude-501/-Users-jasonstephenson-modwerk/76602ace-c0e6-49b9-a40d-dacf7dcceed5/scratchpad/s11e/fuzzbox (scripts `fzcommon.sh`, `fz1.sh` to `fz3.sh`, `fzan.py`, `sput.py`, `fzsw.py`, `fzdip.py`, `steps.py` one folder up):
- Screenshots: t1-main-def, t1-setup-def, t1-mix0, t1-mode-1 to -4, t1-mode-back, t1-sput64, t1-sput127, t1-sput0, t1-dist0, t1-dist127, t1-dist64, t1-tone0, t1-tone127, t1-tone64, t1-vol0, t1-vol127, t1-vol64, t1-mix64, t1-mix127, t1-setup-open, t1-preend, t1-postend, t2-sput64, t2-sput127, t2-vint-sput127, t2-vint-sput0, t2-dist0, t2-dist127, t2-tone0, t2-tone127, t2-vol0, t2-vol127, t2-mix64, t2-main-open, t2-preend, t2-postend, t3-fx1-main, t3-fx1-setup, t3-fx1-tone0, t3-switch-end, t3-fx2-setup, t3-fx2-main, t3-fx1-main-open, t3-preend, t3-postend (.png).
- Takes: t1-sust, t1-dry, t1-mode1 (VINT), t1-mode2 (CLIP), t1-mode3 (OCTV), t1-sust2, t2-sust-sput0/64/127, t2-vint-sput127, t2-vint-sput0, t2-dist0, t2-dist127, t2-tone0, t2-tone127, t2-vol0, t2-vol127, t2-mix64, t3-fx1, t3-switch (with t3-switch-times.txt), t3-two, t3-two-edit (.npy); trial logs t1.log to t3.log, the run outputs fz*-run.out and diaglog-final.txt.
- For the author: how the four MODEs, SPUT and the MODE switch sound; whether SUST at TONE 0 (about 6.5 dB above TONE 64 at the same VOL) is as meant.

## The booked room, and the rebuild on main (22 December 2026)

The package still declares **301 cycles a sample**, the figure the base books for each pick, as 0.2.0 did. The measured worst, 283.7 executed instructions a sample in dsp_host (281.6 before the smaller program), stays under it, but 0.2.1 gets no extra room: it is lighter on the DSP, yet no more instances fit at once than with 0.2.0. The release note, README and manifest now say so. The qualification records the measured worst (284, from 283.7) under the declared 301, which the base keeps booking.

After merging main (base 0.8.10): `build-modules-isolated.sh` on ebec9a159 (image d8d79fff), `modules:import --development` (only the build record moved), Tape Echo's and Euclid's standalone recipes re-pinned, then `octatrack:module-packages -- --check`: every package identical, Fuzzbox **756c26df** (SHA-256 `756c26df539bcc61ab9b0a4db1b11fcb7e4ef5dc35d1fb33e8a9b1a42c133fe8`), the file the procedure, step 11 and the author's Keep ran. Every unit run above was on base 0.8.5 (`ddb56b72`, the flashed base, and its development twin 117eb07f); none on 0.8.10. Fuzzbox saved in a Part, then a Part reload and a power cycle, was done on 0ddbf0c5 (8 December: "everything survived"), not yet on 756c26df.
