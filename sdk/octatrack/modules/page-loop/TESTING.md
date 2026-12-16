# Page Loop testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify.py`, 6 December 2026: passed. The six stock guards in `manifest.py` (address, length, SHA-256) match the stock bytes Hteah's manifest names at octabam `ad1523f2`; the sites and symbols are upstream's; octabam's key-row repoint is gone; `runtime.json` subscribes `pl_key` to `module_key`; `pageloop.s` assembles with `m68k-elf-as -mcpu=54455`, every detour and runtime symbol defined, nothing undefined.
- Upstream, reported, not rerun here: octabam's `verify_page_loop.py` (8thmyth, kept in `upstream/tools/verify/`) passed under octabam's ColdFire port (MKI) with the key on octabam's layer repoint: loop on and off, the play step looping, in time on exit, other tracks untouched, a short page, a MIDI track, past the pattern's wrap, STOP and PLAY again, and a pattern change ending it.

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

### Test procedure: page-loop 0.1.0-experimental, 2026-12-07

Build: revision `8d29d5e3e623`, package `page-loop.mwrm` SHA-256 `baa3206eb3e3c8d241d12f82dea45f9708c870317cb54be35070375e2fdadd11`. `npm run test:procedure -- page-loop --share /tmp/modwerk-share.sock --no-emulator --out page-loop`, 309 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft page-loop` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- page-loop --build-only --out page-loop/page-loop.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T1, T5, T7, T8 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out page-loop/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry page-loop/device-test.md page-loop/page-loop.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T1, T5, T7, T8; working = saved | `node scripts/device.mjs try page-loop/page-loop.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log page-loop/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start page-loop/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out page-loop/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' page-loop/page-loop.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start page-loop/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed (8 December 2026, 240 s trial): on T4 in GRID RECORDING, playing, PAGE + TRIG1 showed LOOP PAGE 1, again LOOP OFF, PAGE + TRIG4 on this 16-step pattern NO SUCH PAGE; captured from the LCD while PAGE was held. Not observed: the loop by ear, a 64-step pattern, a pattern change ending the loop |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- a key gesture: the gesture in menus, SETUP pages, dialogs and the message box; a quick second press; a module holding a neighbouring gesture; each modifier (FUNC, SCENE A, SCENE B, a held trig) held before the window opens and pressed once it is open, the Part's working copy still equal to its saved one after (a screen check misses a silent lock) (docs/OCTATRACK_MODULE_EDGE_CASES.md#key-gestures-in-windows)
- a track machine: the project naming it after it is removed (MISSING); a Part change into a Part that uses it while playing (docs/OCTATRACK_MODULE_EDGE_CASES.md#projects-and-the-installed-modules)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A page past the pattern's end | the README promises NO SUCH PAGE | step 11: PAGE + TRIG4 on 16 steps | passed |
| Loop on and off while playing | the play-step shadow | step 11 | passed: LOOP PAGE 1, LOOP OFF |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package baa3206eb3e3, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Performance

Measured in the emulator, not on hardware: the adapted ot_emu (`--mkii --dsp --frame`, pace off) on the development twin 17abd3e0 of base 0.8.5, the DRUMS fixture card, transport playing, 8 December 2026, with the package the unit ran installed as a trial over the emulated USB link. A private runner (not in the repository) set PC watches on every instruction of the module image, on stock's MIDI handlers and on the frame interrupt's epilogue, and sent the same 15 s flood with the module and without it: one three-byte message every emulated ms, a clock byte every 10 ms (250 BPM), STOP and PLAY, Part 2 and Part 1, and the module's own gestures. The record is evidence/performance.json; `npm run perf:audit -- check sdk/octatrack/modules/page-loop/evidence/performance.json`:

```
✓ record          coldfire record for page-loop@0.1.0-experimental
✓ cycles          worst event 4176 of 96505 cycles (4%)
✓ stock benchmark under the same flood the longest frame interrupt grows by -0.3 us (-0.1% of the 362.8 us frame) and idle time falls by 0.6 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

How the cycles were counted: One event is one frame interrupt's module work: the play-step advance, wrap and transport start detours for every track the sequencer steps in that frame. Static: all 16 tracks stepping and wrapping with one looped over a one-step span, about 475 instructions (pl_map's loop at 15 iterations). Measured under the flood below (PC watches on every instruction of the module image): at most 261 module instructions in one frame; pl_inc_a at most 40 a call over 704 calls. Priced at 16 cycles an instruction; budget: one 362.8 us frame at 266 MHz. The key handler (pl_key, UI task) took at most 91 instructions over 88 entries.

