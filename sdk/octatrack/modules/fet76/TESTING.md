# FET76 testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## 0.1.1: the same sound for fewer DSP cycles, 26 December 2026

Everything up to the unit table ran on a Mac, in the DSP emulator and the chip's cycle model. The sections after it are 0.1.0's record.

| | 0.1.0 | 0.1.1 |
|---|---:|---:|
| Executed instructions a sample, dearest block with a trig split | 305.0 | 186.5 |
| The same without a split | 292.5 | 172.8 |
| Cycles a sample in the chip model, dearest block with a split | 484.6 | 242.8 |
| The same without a split | 459.3 | 215.4 |
| Program words on each core, code and table | 401 + 143 = 544 | 358 + 143 = 501 |

The model is `sdk/cycle-scan/interlock_scan.py`; the dearest blocks come from 960 blocks of full-scale noise with fixed and moving knobs and splits at 0, 1, 5, 8, 11 and 15. No setting and no signal changes the cost. State is 51 words an instance, r7 $00 to $32.

For the package: `npm run module:dev -- fet76 --build-only --cycles 187 --cycles-kind executed --state 51 --slots both --buffer 0`. Booked at 7/4 that is 327 cycles, and eight copies on a core 2,618 of the 3,120 T5-T8 have for effects.

What changed in `fet76.asm`:

- Constants, state and scratch are read and written with parallel moves, in order, by three pointers.
- Both channels go through the gain cell and the output stage together; the two subroutine calls a sample are gone.
- The constants that no knob moves are written once, in `init`.
- `1 - ka`, `1 - KXB - kr` and `(T + EMAX) / 64` are made once a block, so a product replaces a product and a sum in the loop. All are exact.
- The output gain past 7 bits is a multiplication by its power of two instead of a second `normf`.

`python3 -B sdk/octatrack/modules/fet76/verify.py`, all gates pass:

- Upstream's gates as below, unchanged, with the same figures.
- New: sixteen copies in one run, eight on each core, each with its own split (0 to 15), signal, knob moves (every block to every 40th) and junk in its r7 block, against `fet76_ref.fixed()`: 0 LSB. The model is unchanged, and 0.1.0's own code passes the same gate, so it is 0.1.0 too. A planted one-count error in the divisor fails it.
- New: no instruction decodes as `mpysu`.
- Corrected: the state gate's junk went to X:$0001, not into the instance's r7 block at X:$6100. It goes there now, over 132 words. 0.1.0's code passes it as well.

Against 0.1.0's assembled code in a composed image: `verify_ident.py`, 67 of 67 renders identical, on both payloads. Another 96 renders of 400 blocks with random signals, random moving knobs and splits 0 to 15: identical. Eight copies on one core at once render what each renders alone. Two seconds of eight copies on each core in turn, with every knob moving every block and the write guard on: no stray write, no clobber.

Instruction forms: every operation and every parallel move was looked up in the OS's own DSP code and in the released modules' sources. All of them are in one or the other. 52 whole pairs are new although both halves are known. An emulator cannot prove those; they ran on the unit (below).

### Test procedure: fet76 0.1.1-experimental, 28 December 2026, software steps

Build: revision `9ff9ec455`, package SHA-256 `51283ffd4f2b1c3ab72a5b3ffe1ead5c71f60b3784432f6c8507c73f7a9dd898`. `npm run test:procedure -- fet76 --package public/octatrack-modules/fet76/0.1.1-experimental.mwrm --no-unit --no-emulator`: steps 1 (software checks), 2 (beside every other module), 3 (name the build) and 4 (DSP cost model) passed. Steps 5 to 12 did not run in it; what ran on the unit that day, with this package, is in the table below.

### On a unit, 0.1.1, 28 December 2026

The owner's MKII, OS 1.40C, a development twin of base 0.8.13 run from memory, the empty bank D, all tracks muted (USB Audio records them before the mutes).

| Check | Result |
|---|---|
| Every knob end to end while playing, T1, then T1 and T5 | no stop, no skipped frame, no refusal |
| Eight on a core, FX1 and FX2 of four tracks, T1-T4, then T5-T8, then all tracks at once, at the settings it starts with | all 16 played; with all tracks at once, DSP peak 52 % on T1-T4 and 60 % on T5-T8, no skipped frame |
| 60 Part changes while playing between full sets (tapehead and fet76) | no stop, no skipped frame, both Parts unchanged |
| CPU price (`npm run device:price`) | 0 % of a frame; the curve is in `evidence/frame-cost.json` |
| Recorded over USB against 0.1.0, two takes of each | closest pair of bars 113.4 dB below the signal; two takes of the old version: 114.8 dB; no gap, no skipped frame |
| A Part set up with 0.1.0 and still in memory when 0.1.1 replaced it, in the emulator (`ot_emu`, on the Mac) | kept its effect and every byte, and played without a fault; not saved to a card or loaded from one |
| Listened to on the unit; a project saved with 0.1.0; a power cycle with it installed; an MKI | not tested |

## Render gates (computer, not hardware), 0.1.0

`python3 -B sdk/drafts/fet76/verify.py`, 6 Dec 2026, on 0.1.0's `fet76.asm` (401 words, table 143), dsp_asm and dsp_host from the octabam upstream tools checkout: all gates pass.

- Bit-exact against `fet76_ref.fixed()` on a −6 dBFS tone, drums-like bursts and −12 dBFS noise (L ≠ R), 26 knob sets each: 0 LSB difference. Also a block split at frame 7 and LFO-dirty page words.
- State: the r7 block pre-filled from two seeds gives the same output as a clean one (defaults, and everything at its dearest).
- No wrap at ATK 0 with INPT/OUTP up to 127: 0 samples of the wrong sign.
- MIX 0 exact passthrough; silence in, exact zeros out.
- On the fixed-point model: ratios 4.0, 7.6, 11.0 and 17.2:1 (3 to 9 dB over threshold); ATK 0 gives no gain reduction; THD 0.26 % at 1 kHz with 10 dB of limiting at REL 0; release after a 5 ms peak 10 ms, after 1 s of limiting 280 ms at REL 64.

## On the unit, 0.1.0

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package d31be0ab, built with `npm run module:dev -- fet76 --build-only --cycles 315 --cycles-kind executed --state 132 --slots both --buffer 0`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: fet76 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `fet76.mwrm` SHA-256 `d31be0ab0ce2ee561122777e21cd2c84170c14809e2057578b5f6e7227cc649b`. `npm run test:procedure -- fet76 --package pkgs/fet76.mwrm --share /tmp/modwerk-share.sock --no-emulator --out fet76`, 562 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft fet76` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out fet76/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry fet76/device-test.md pkgs/fet76.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/fet76.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log fet76/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start fet76/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out fet76/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/fet76.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start fet76/part-start.json` | logs/10-restore.log |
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
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: FET76, FET76, FET76, FET76, FET76, FET76, FET76, refused (a refusal is the DSP budget saying no) |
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

Tested on a unit: package d31be0ab0ce2, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

0.1.1: [evidence/performance.json](evidence/performance.json), emulator figures. 0.1.1's unit readings of 28 December 2026 (its CPU price and frame cost) are in `evidence/cpu-price.json` and `evidence/frame-cost.json`.
