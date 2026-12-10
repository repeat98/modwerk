# VCA160 testing

Record what you ran, on which build and which unit, and what you saw. Emulator and host runs are kept apart from hardware ones.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package 24d2a20b, built with `npm run module:dev -- vca160 --build-only --cycles 172 --cycles-kind executed --state 132 --slots both --buffer 0`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

The cost step's first reading (07:57) put VCA160 2.3 points above stock at rest, inside the longest frame's scatter on this pattern (its four curve points read -3.9 to -6). `npm run device:price -- --curve` ran again on the same package at 09:36 and read 0 at rest, first 0, each 0; the record (evidence/cpu-price.json, frame-cost.json) takes that second reading. Both are kept with the run's logs.

### Test procedure: vca160 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `vca160.mwrm` SHA-256 `24d2a20b4aef75abef0fc0d29669d6c2dc222c7371d4dcbb5a4adda1095f1625`. `npm run test:procedure -- vca160 --package pkgs/vca160.mwrm --share /tmp/modwerk-share.sock --no-emulator --out vca160`, 577 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft vca160` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out vca160/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry vca160/device-test.md pkgs/vca160.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/vca160.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log vca160/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start vca160/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out vca160/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/vca160.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start vca160/part-start.json` | logs/10-restore.log |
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
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: VCA160, VCA160, VCA160, VCA160, VCA160, VCA160, VCA160, VCA160 (a refusal is the DSP budget saying no) |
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

Tested on a unit: package 24d2a20b4aef, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Host gates (dsp_host, 6 December 2026)

`python3 -B verify.py` on these files, all gates passed:

| file | SHA-256 |
|---|---|
| vca160.asm | 1bb26e926ede5f138619172574a2a9d493822eb14a08ed83256a0379c2b32664 |
| vca160_ref.py | ccc4d31f5d4e8cdfe12aaedea6cc63b0ff246e091fbf4b7e95e88f476debda9a |
| manifest.py | 5728b724630d7ddfddb6f6f760bb46dbba64548723062538c1920f0f06478358 |
| dsp_gate.py | 4c33a6acb89b845b9d90e4ff324f326791716ddb2ddb371cea2f38f33870cb96 |

- Decodes as written: signed products only (x0,y1 and x0,x0), no rep, no label prefix, state inside X:(r7+$00..$0b).
- Bit for bit against `vca160_ref.fixed()`: defaults, every knob at its ends, OVER knee, trig split, LFO fraction bits, two stereo renders, knob automation, garbage state before init, two seeds; KEY from this core's bus and from the other core's window (both halves, counters 0–3), all eight KEYs on eight different slots, KEY out of range, KEY with a split, a bus with no seed mark and one with a counter out of range (KEY acts as OFF).
- Exact passthrough below the threshold at OUT 0 dB and at MIX 0; silence in gives exact zeros.
- Published attack at 120:1: 15.8 ms / 6.7 ms / 2.8 ms for 10 / 20 / 30 dB over (the unit: 15 / 5 / 3 ms); release 123 dB/s (125).
- Ratios on a tone 10 dB over: +5.04 dB (2:1), +2.56 (4:1), +0.08 (120:1), −10.00 (−1:1).
- KEY T1 with a −6 dBFS key ducks a −30 dBFS tone −18.63 dB, the float law's −18.63.

## Stock flows

Not tested.

## Sound quality

Not tested: aliasing, DC, clipping and idle behaviour (npm run fx:audit not run).

## Performance

Cycle meter in dsp_host at the dearest setting (THRS 0, RATI 127, OUT 127, KEY T5 from the window, KNEE OVER): 156.4 executed instructions a sample, the worst block. Upstream's static count was 159 cycles a sample before the key sum, which adds about 70 instructions a call (about 4.5 a sample). Not measured on a unit; evidence/performance.json not written yet.
