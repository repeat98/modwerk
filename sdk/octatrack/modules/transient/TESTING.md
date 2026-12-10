# Transient testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify.py` (the author's render gate, adapted to assemble the module itself), in dsp_host on this port's `transient.asm` (unchanged from octabam `ad1523f2`), 6 December 2026: every check passed. Defaults and MIX 0 are bit-exact passthroughs; a negated input gives the negated output within 3 LSB; the gain on a tone burst matches `transient_ref.py` within 0.062 dB for ATCK and SUST at both ends and ATCK with TIME 127; level independence within 0.033 dB at -18, -33 and -48 dBFS; a settled 1 kHz tone holds at +0.13 dB; a decaying tail's gain steps by at most 0.05 dB; every knob renders at 0 and 127.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package 51a0a9cb, built with `npm run module:dev -- transient --build-only --cycles 175 --cycles-kind executed --state 132 --slots both --buffer 0`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: transient 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569`, package `transient.mwrm` SHA-256 `51a0a9cbce5debc3d305533c0990ca08fd4a422f6c9b0ac0fe5d5ce47e307bd4`. `npm run test:procedure -- transient --package pkgs/transient.mwrm --share /tmp/modwerk-share.sock --no-emulator --out transient`, 564 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft transient` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out transient/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry transient/device-test.md pkgs/transient.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/transient.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log transient/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start transient/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out transient/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/transient.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start transient/part-start.json` | logs/10-restore.log |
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
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: TRANSIENT, TRANSIENT, TRANSIENT, TRANSIENT, TRANSIENT, TRANSIENT, TRANSIENT, TRANSIENT (a refusal is the DSP budget saying no) |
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

Tested on a unit: package 51a0a9cbce5d, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Sound quality

Not tested. npm run fx:audit checks aliasing, DC, clipping and idle behaviour (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template dsp (docs/MODULE_PERFORMANCE.md).
