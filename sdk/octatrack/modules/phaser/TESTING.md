# Phaser testing

## 0.1.1: fewer DSP cycles, the same sound (24 December 2026)

Its last part ran on a unit; the rest comes from the emulator and the chip's cycle model on a Mac. Everything after this section is
0.1.0's.

`engine.asm` now takes a block (at most 16 frames) one stage at a time, the control first and then the audio, instead of one sample at a
time. Coefficients stay in registers, and almost no instruction waits for the one before it.

| A sample | 0.1.0 | 0.1.1 |
| --- | ---: | ---: |
| Executed instructions, defaults (4 stages) | 167.9 | 105.0 |
| Executed instructions, dearest (12 stages, BEAT) | 265.1 | 170.2 |
| Worst case with a trig split, and what the package books | 274.6, 285 | 183.8, 184 |
| Cycles in the chip model, 4 and 12 stages | 261 and 375 | 123 and 189 |
| Program words on each core | 365 | 422 |

Compared bit for bit with 0.1.0:

- 200 random renders in `dsp_host`, audio and state after every block: random knobs and knob moves, blocks of 16, 15, 8, 5 and 1 frames,
  trig splits, both cores, FX1 and FX2 state blocks, garbage before `init`, LFO fraction bits, 20 to 320 BPM and five kinds of input. None
  differs, and nothing above X:(r7+$83) is written.
- `sdk/cycle-scan/verify_ident.py` on the composed image: 58 of 58 settings identical on both DSP cores' payloads.
- The comparison notices small faults. Planted on purpose, a lost rounding in the all-pass and a slower glide each showed in every render.
- `verify.py` passes all 33 gates against the unchanged [reference.py](reference.py), `test_reference.py` 18 of 18, and `perf.py`'s stress run
  ends with no clobber and no hang (732.8 and 705.9 instructions a sample a core, four instances each).
- **Instruction forms.** Address-register numbers aside, every operation, every parallel move and every other instruction also occurs
  in the original OS's DSP code or in a released module that has run on a unit. Only code reached from an entry point counts; a table
  read as code proves nothing. Taken whole, 30 different instructions are new to the chip, and the emulator cannot prove them; the recordings
  below are their test on the chip.

`engine.asm` is `94db94b96abf3333…` (SHA-256).

### On a unit, 25 December 2026

The owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `ca3f8750` of base 0.8.11. The release package (`7a0e257b056f`) ran in unsaved trials with every track muted. None of them left a crash or stall record.

- **DSP load.** One Phaser on T1 FX2, beside a sample on every track, took 2.7 points of the DSP that T1–T4 share. 0.1.0 took 5.2 (8 December 2026, an older base). Three readings of 8 s each ([record](evidence/cpu-price.json)).
- **CPU.** Installed and unused, or in use on one track, it added no measurable time to the audio frame. The longest frame with one to four instances read +2.2, +0.8, -0.1, +0.4 points, which is the scatter of single readings ([record](evidence/frame-cost.json)).
- **Part changes.** 150 Part changes with this release and the new Phaser, Mackity, TZ Flanger, Resonator, Midiverb and Repitch on different tracks: no stop, no skipped frame, longest frame 101.7 %.
- **Sound.** 0.1.0 and 0.1.1 were recorded over USB one after the other, the sweep held still (DEP 0) at three settings and time-stretch off. The best-matching bars differ by -51 to -61 dB; two bars of 0.1.0 differ by -48 to -58 dB. A moving sweep starts somewhere else at every take, so it was compared in the DSP emulator only, where it is bit-identical.

Not done: listening by ear, a saved Part or project with it, a power cycle with it installed, an MKI and the unit steps of the test procedure (6 to 11).

### Test procedure: phaser 0.1.1-experimental, 25 December 2026, software steps

Build: revision `de24494ae`, package SHA-256 `7a0e257b056f44c66594fb1ff9053f4106523d0fe534ee504db998c933badf5b`. `npm run test:procedure -- phaser --package public/octatrack-modules/phaser/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day is listed under "On a unit, 25 December 2026".

Everything below ran on 6 December 2026 on a Mac (Apple silicon) with octabam's DSP56300 tools (`dsp_asm`, `dsp_host`, the disassembler) built locally, on draft source `engine.asm` SHA-256 `7d7077a9f6b7607d…`, without firmware. None of it comes from a unit or from ot_emu.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package 965f279e, built with `npm run module:dev -- phaser --build-only --cycles 285 --cycles-kind executed --state 132 --slots both --buffer 0`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: phaser 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `phaser.mwrm` SHA-256 `965f279ec657e055e28067b36c2838c107327b397f21b499684b2b73f49a6a8e`. `npm run test:procedure -- phaser --package pkgs/phaser.mwrm --share /tmp/modwerk-share.sock --no-emulator --out phaser`, 565 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft phaser` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out phaser/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry phaser/device-test.md pkgs/phaser.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/phaser.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log phaser/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start phaser/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out phaser/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/phaser.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start phaser/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: picked by keys on T2 FX1 and FX2 in a 150 s trial (8 December 2026); the SETUP page with the module selected and its page captured from the LCD on each slot; 6 s of playing on each with health read, no new crash or stall record; the trial rolled back and the Part was put back. MAIN and CUE over USB not recorded |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both FX slots | one engine on two slot layouts | step 11: picked on T2 FX1 and FX2, both pages captured | passed |
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: PHASER, PHASER, PHASER, PHASER, PHASER, PHASER, PHASER, refused (a refusal is the DSP budget saying no) |
| Part switches while playing | the loader swaps code with the Part | step 7: 12 Part switches; step 8: soak with program changes and CCs | passed: 12 of 12 ran their own effects within 3 s; soak passed |
| Admission on a medium pattern | its frame cost beside stock | step 9: alone on C02 (empty) and C05 (medium, built by device:price, unsaved) | passed: admitted, 0 dropped, 0 stalls |
| A trial that expires | rollback with the page open | step 11: the 150 s trial ended with the effect still picked | passed: rolled back, Part put back |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 965f279ec657, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Render gates (dsp_host): RENDER

`python3 -B verify.py`: **37 of 37 pass**, bit for bit against [reference.py](reference.py) (an instruction-level model on 24-bit words and a 56-bit accumulator):

- every instruction decodes as written, every product the signed x0,y1 form (two `macr`), no `rep`, no label a prefix of another, state inside X:(r7+$00..$41);
- the defaults; the dearest setting (12 stages, BEAT); every knob swept over its range at each stage count, FREE and BEAT; STGS stepped while playing, also with a trig split every block; BEAT at 30, 99, 175 and 300 BPM through all eight divisions; BEAT with no tempo word (reads 120); a knob word with an LFO's fraction bits; an STGS word with companion bits; a trig split every block; garbage state before init; the same output from state filled with two seeds; two instances, the first on an FX2 state block (tempo at r6+$13) and the second on an FX1 one (tempo at r6+$19), each with its own tempo;
- silence in is exact silence out at the defaults, the dearest setting and every knob at 0; MIX 0 is the dry track bit for bit at 12 stages, FB 127, BEAT; a burst's tail settles to 13 LSB (dearest) and 4 LSB (DEP 0, slowest FREE) after 2.5 s.

`python3 -B test_reference.py` (no tools, 18 tests, all pass): the table rounds its formula and rises; the coefficient's -90 degree point is where the formula puts it; 4/6/8/12 stages give 2/3/4/6 notches in the audio band at a still sweep; the first notch of 4 stages sits where the table says (within 0.05 octave); CENT moves the notches up; FB of either sign raises peaks by over 6 dB; FREE spans 0.042-7.8 Hz; BEAT's rate is within 0.01 % of the tempo at 60, 120, 133 and 175 BPM in all eight divisions; the slot test; an STGS change clears the chain; a full-scale input at the dearest setting stays inside the 24-bit range.

### What the first build got wrong

The first build truncated the all-pass products. A truncation error enters each stage's state with a gain of 1/(1 + c), about 100 at the bottom of the sweep, so after a burst the output sat 155 LSB (-95 dBFS) below zero and never settled (fx:audit's idle check failed at -88.5 dBFS). Rounding both products (`macr`, convergent) costs nothing and leaves a few LSB of noise; the tail gate in verify.py now holds it under 32 LSB.

## Sound quality

`npm run fx:audit -- plan`, rendered through `dsp_host` with `python3 -B verify.py --fx-audit PLAN RENDERS [KNOB=value ...]`, then `npm run fx:audit -- check`. The signals reach the effect at the level the plan gives.

Still sweep (DEP 0), no feedback (FB 64), 12 stages, MIX 127: **every check passes**.

| signal | out dBFS | harmonics | aliasing | residual | DC dBFS | rails |
| --- | --- | --- | --- | --- | --- | --- |
| 1,100 Hz -12 dB | -18.9 | -128.1 | -131.2 | -113.5 | -138.4 | 0 |
| 1,100 Hz -1 dB | -7.9 | -138.8 | <-140 | -124.4 | -138.5 | 0 |
| 2,701 Hz -12 dB | -12.9 | -135.7 | -135.3 | -119.6 | -138.4 | 0 |
| 2,701 Hz -1 dB | -1.9 | <-140 | <-140 | -130.6 | -138.5 | 0 |
| 5,301 Hz -12 dB | -18.0 | -134.4 | -129.3 | -114.3 | -138.4 | 0 |
| 5,301 Hz -1 dB | -7.0 | <-140 | -140.0 | -125.4 | -138.5 | 0 |
| 9,102 Hz -12 dB | -14.3 | <-140 | -131.4 | -118.1 | -138.4 | 0 |
| 9,102 Hz -1 dB | -3.3 | <-140 | <-140 | -129.0 | -138.5 | 0 |

Idle: digital silence. DC: -60 dBFS in, -60.0 out after 1.5 s.

Still sweep (DEP 0), FB 127: the -12 dB tones are clean (harmonics -123 to below -140 dBc). Two -1 dB tones land on a ringing peak (2,701 Hz out at -0.7 dBFS, 9,102 Hz at 0.0) and are limited at full scale (3,986 samples on the rail at 9,102 Hz): harmonics -27.7 dBc and aliasing -24.1 dBc there. That is the feedback's resonance driven by a full-scale tone; the README says so. Idle: 1 LSB (-126.4 dBFS), noted. DC: -60 dBFS in, -50.9 out (the loop's gain of 1/(1 - 0.79) at DC), inside the -45 limit.

Dearest (SPD 127 BEAT 1/16, DEP 127, FB 127, CENT 127, 12 stages): the moving sweep's sidebands read as "aliasing" (-12.5 to +3.1 dBc), as the guide warns for a modulated effect; the still-sweep runs above are the aliasing figures. Idle: -115.6 dBFS, noted ("still decaying or noisy"), within the -90 limit. DC -51 dBFS, OK.

Not run: the knob-compare (`fx:audit -- compare`), `verify_knob_clicks.py` and `octatrack-clicks.py`. Not listened to.

## Stock flows

Not tested. It adds only an FX list entry through the base; it takes no key, screen or stock site.

## Performance

`python3 -B perf.py`, then `npm run perf:audit -- check evidence/performance.json --stamp`:

| check | result |
| --- | --- |
| cycles | 4 x 264 = 1,056 of 3,120 per sample per core (34 %), measured 274.6 per instance |
| stock benchmark | 274.6 vs CHORUS 293.06 (0.94x); SPRING REV 314.19 (0.87x); the dearest stock effect 330.94 |
| stress | 4 per core, eight tracks, every parameter word moving, 2 s, -guard -dirty: no clobber, no hang |

Measured (executed instructions a sample, worst block): defaults (4 stages) 167.9 unsplit, 175.6 with a split; dearest (12 stages, BEAT) 265.1 and 273.9; moving 265.4 and 274.6. The stock figures are VIBRATO's record on the original image, not re-run here. The CPU price on a unit: not measured.

## Files

`engine.asm` `7d7077a9f6b7607d…`, `reference.py` `e1be7d5e7ae01716…` (SHA-256, first 16 hex digits).
