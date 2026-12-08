# Spectrum testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Render gates (computer, not hardware)

`python3 -B sdk/drafts/spectrum/verify.py`, 6 Dec 2026, on this draft's `spectrum.asm` (987 words, P table 33), dsp_asm and dsp_host from the octabam upstream tools checkout: all 54 gates pass.

- Identity: LADR, SEM and ISO render bit-identical to upstream's `spectrum.asm` at ad1523f2 (its VOWL tables in the P table, FX1) on stereo noise over six knob sets each: 0 LSB difference.
- FX2: an FX2 instance renders the same as an FX1 one in all three modes (upstream ran FX2 as a dry pass). MODE 3, an octabam VOWL Part, renders as SEM.
- State: the whole r7 block pre-filled from two seeds gives the same output as a clean one, in all three modes at rest and at their dearest.
- Upstream's gates, VOWL's and FX1-only's removed: the defaults are an exact passthrough; LP 12.1 dB/oct at FREQ 30; SEM's HP and BP block DC, SHPE 0..127 holds a tone at the cutoff within 0.5 dB; ISO tracks `capacitor2_ref.py` (mean error under 0.02, level within 1 dB) at three settings; ENV and LDP move the cutoff; the BP peak sits on the FREQ taper; RES 127 stays below full scale and lets go after a clipping burst; LADR is a 4-pole with resonance rising with RES; every knob at both ends renders.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

The unit ran package 1e785be8, built with `npm run module:dev -- spectrum --build-only --cycles 285 --cycles-kind executed --state 132 --slots both --buffer 0`; rebuilt from this pull request's source on 8 December 2026 it comes out byte for byte the same.

### Test procedure: spectrum 0.1.0-experimental, 2026-12-08

Build: revision `ffa27b89e569` with uncommitted changes, package `spectrum.mwrm` SHA-256 `1e785be84554e98f4e00cb0339d49b6107ac4369e0d1aabc2c447c75795d1a4f`. `npm run test:procedure -- spectrum --package pkgs/spectrum.mwrm --share /tmp/modwerk-share.sock --no-emulator --out spectrum`, 564 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft spectrum` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T3 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out spectrum/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry spectrum/device-test.md pkgs/spectrum.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T3, T4 focused again; working = saved | `node scripts/device.mjs try pkgs/spectrum.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log spectrum/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start spectrum/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out spectrum/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 pkgs/spectrum.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: back on C02 from C05, T4 focused again; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start spectrum/part-start.json` | logs/10-restore.log |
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
| Both DSP cores, all eight tracks at once | each core charges its own budget | step 7: picked on T1 (core 1) and T5 (core 2), then on all eight tracks playing | passed: SPECTRUM, SPECTRUM, SPECTRUM, SPECTRUM, SPECTRUM, SPECTRUM, SPECTRUM, refused (a refusal is the DSP budget saying no) |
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

Tested on a unit: package 1e785be84554, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Sound quality

Not tested: no aliasing, DC, clipping or idle check with npm run fx:audit yet (docs/module-guides/effects.md, Sound quality).

## Performance

Not measured. Upstream priced its station on VOWL, which is gone; ISO is now the dearest loop. Listing it needs evidence/performance.json (npm run perf:audit -- template dsp, docs/MODULE_PERFORMANCE.md) and a CPU price from a unit.
