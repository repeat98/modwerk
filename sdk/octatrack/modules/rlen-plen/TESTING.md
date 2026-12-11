# RLEN PLEN testing

## On the unit

Steps 6 to 10 of the test procedure ran on the owner's unit (development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C), step 11 by hand in timed trials; the owner's own stage (listening, the Keep, a power cycle) has not run yet.

### Test procedure: rlen-plen 0.1.0-experimental, 2026-12-07

Build: revision `8d29d5e3e623`, package `rlen-plen.mwrm` SHA-256 `0fdf318fed33a0cf6df2a4980e993359c50672d9e9b322d738b18b7076631d2c`. `npm run test:procedure -- rlen-plen --share /tmp/modwerk-share.sock --no-emulator --out rlen-plen`, 309 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft rlen-plen` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed | `npm run module:dev -- rlen-plen --build-only --out rlen-plen/rlen-plen.mwrm` | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on C02: working = saved, saved once so that RELOAD works at the end; T1, T5, T7, T8 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out rlen-plen/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry rlen-plen/device-test.md rlen-plen/rlen-plen.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on C02: Part 1 on C02 reloaded, mutes back to T1, T5, T7, T8; working = saved | `node scripts/device.mjs try rlen-plen/rlen-plen.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 32-35 --log rlen-plen/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start rlen-plen/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out rlen-plen/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' rlen-plen/rlen-plen.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on C02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start rlen-plen/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed (8 December 2026, 240 s trial): FUNC + REC1 opened RECORDING 1 SETUP 1; encoder C turned RLEN past MAX to PLEN, which held at the end of the range, and back to MAX (it takes several detents a step). Not run: a PLEN recording and its length, QREC PLEN |  | LCD captures (kept on the tester's computer) |
| 12 | Submitter's own stage | unit | not yet: the owner's listening, Keep and power cycle |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- timing: the slowest and fastest tempo, track speed and swing; pattern and bank changes on the beat; the arranger (docs/module-guides/sequencing.md)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| RLEN at the end of its range | PLEN is a value past MAX | step 11: encoder C up past PLEN | passed: stays PLEN |
| Back to stock values | MAX must stay reachable | step 11: encoder C down | passed: MAX |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package 0fdf318fed33, development twin 17abd3e0 of base 0.8.5 (RAM boot, nothing flashed), MKII, OS 1.40C, test:procedure steps 6, 7, 8, 9, 10; the developer's stage not yet.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested. To compare with and without the module: RLEN 1..64 and MAX takes, and loading a Part saved with PLEN on a unit without the module (it should read MAX).

## verify.py

Run 6 Dec 2026 on macOS, m68k-elf binutils from Homebrew:

- plen_cave.s links at 0x400d7980 to the author's 298 bytes (SHA-256 71034f88…7ab0): pass.
- The cave's length arithmetic, for every tempo24 from 720 to 7200 (30 to 300 BPM), length 2..64 and every scale: within half a sample of T x 2,646,000 / tempo24, no 32-bit overflow: pass.

## Performance

Measured in the emulator, not on hardware: the adapted ot_emu (`--mkii --dsp --frame`, pace off) on the development twin 17abd3e0 of base 0.8.5, the DRUMS fixture card, transport playing, 8 December 2026, with the package the unit ran (0fdf318f) installed as a trial over the emulated USB link. A private runner (not in the repository) set PC watches on every instruction of the module image, on stock's MIDI handlers and on the frame interrupt's epilogue, and sent the same 15 s flood with the module and without it: one three-byte message every emulated ms, a clock byte every 10 ms (250 BPM), STOP and PLAY, Part 2 and Part 1, and the module's own gestures. An earlier note here said nothing runs every frame: the flood shows the length read (`plen_cave`) on the sequencer's path, 27687 calls in 15 s. The record is evidence/performance.json; `npm run perf:audit -- check sdk/octatrack/modules/rlen-plen/evidence/performance.json`:

```
✓ record          coldfire record for rlen-plen@0.1.0-experimental
✓ cycles          worst event 1344 of 96505 cycles (1%)
✓ stock benchmark under the same flood the longest frame interrupt grows by 0.8 us (0.2% of the 362.8 us frame) and idle time falls by -0.1 points vs stock
✓ stress          1000 messages/s at 250 BPM for 15 s, no stuck note, no hang, 0 dropped
```

How the cycles were counted: One event is one frame interrupt's module work: the per-track length read (plen_cave) for each track the sequencer steps in that frame. Static: plen_cave's PLEN PER TRACK path is 60 instructions plus its jsr (61), with two divu.l and five mul; 16 tracks a frame: 976 instructions. Measured under the flood below (PC watches on every instruction of the module image): at most 84 module instructions in one frame, 27687 calls, at most 49 instructions each. Priced at 16 cycles an instruction (above the divides' cost); budget: one 362.8 us frame at 266 MHz.
