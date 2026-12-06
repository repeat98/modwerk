# Scat Johnson testing

## 0.1.0-experimental

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## In dsp_host (no firmware, no unit)

6 December 2026, macOS, Octabam's `dsp_asm` and `dsp_host` from `~/.cache/modwerk-upstream`, `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed `mpy`/`mac x0,y1` only, no `rep`); no label is a prefix of another; state inside X:(r7+$00..$5f); proc returns with m4 and m5 linear again. Bit for bit against `reference.py`: every MODE at a dense setting at 120 BPM, the defaults at 90, 120 and 174 BPM, every SIZE at 140 BPM with DENS 127, every LEN at 160 BPM, every knob swept while events play, a tempo change while playing, a 5-frame trig split every block with a trig word every frame, a trig word without a split, a knob word with an LFO's fraction bits, garbage state before init, state from two seeds, and an FX1-sized slot (allocator base $2000), which passes dry. Exact silence out for silence in, in every MODE at the dearest setting; DENS 0 and MIX 0 leave the track bit for bit; every MODE falls silent within 6 s after the input stops (LEN 16 at 60 BPM).
- perf.py (`evidence/performance.json`): worst 151.8 executed instructions a sample, with a trig split at every position 1-15, every MODE's dearest setting, the defaults and a moving pattern at 120 and 300 BPM; unsplit at most 139.8. Stress: eight instances, four a core, every knob moving every block, trig splits, `-guard 0x4000 -guard-shared -dirty`: exit 0, 0 clobbers, 0 stray writes, core peaks 559.9 and 544.9.
- Cycle meter in verify.py, executed instructions a sample, unsplit: EVEN 135.7, RAND 133.6, FILL 134.4 at a dense setting at 120 BPM; 127.6 to 134.4 at the dearest setting of each MODE at 300 BPM; 35.2 while listening. SPRING REV is 314.19 on the same stock image.
- Not run: two instances with their own buffers (dsp_gate hands every instance the same allocator entry).

## The package

Built with `npm run module:dev -- scat-johnson --build-only --cycles 160 --cycles-kind modeled --state 96 --slots fx2 --buffer 15870`: 160 against perf.py's worst 16-frame block of 151.8 executed instructions a sample (a trig split every block, every knob moving, 300 BPM), 96 state words. The emulator runs below used an earlier package built at 150, `--slots both` and buffer 0 (f8ba7e07): the same DSP code, a different recipe.

## In octemu (an emulator, not a unit)

6 December 2026, `~/coding/octemu` (QEMU ColdFire + dsp56300, octemu a31e912 plus the DTIM audio-clock fix), MKII panel, OS 1.40C, RAM twin of base 0.8.4 (guard build 470342f3), the package `module:dev -- scat-johnson --cycles 150 --state 96` built (SHA-256 d0c2aff7…).

- Trials: before the emulator fix octemu's host-time timers read about 30,000 frame entries a minute as late and the base rolled every trial back. After it, two `module:dev --pick T1:FX2` trials still logged 46 and 2 late entries (the emulator falling behind real time) and were rolled back; a `device try` through `serve` then passed ("no crash, stall, freeze or skipped track logged") and was kept. The kept module survived a restart and was restored on T1 FX2.
- Pick by keys (T1, FUNC + FX2, LEVEL to SCAT JOHNSON, YES): the base's price box read DSP +7 %, MEM +27 %, then the SETUP page showed EVEN, VARY, PTCH, REV, FILT and SWAP and the FX2 page SEED, DENS, SIZE, LEN, GATE and MIX (`media/ot-setup.png`, `media/ot-controls.png`, `media/capture.json`).
- Played by the owner in octemu's window, who then asked for the release. The emulator's audio falls behind real time on this Mac, so this is no judgement of timing on a unit.
- Test procedure with `--target emulator` on the package f8ba7e07 (the review fixes in): steps 1 (software checks), 3 (build), 4 (DSP cost model), 6 (read the unit) and 10 (put back) passed. Step 7, the scripted pass: picked on T1 FX2 (frame peak 715 per mille, admitted in 270 ms) and T5 FX2 (891, 112 ms); on all eight tracks at once, playing, CPU 685 per mille, T1-4 peak 752, T5-8 peak 897, none refused; 12 of 12 Part switches ran their own effects within 3 s; the inventory was unchanged at the end. The base's self-test failed with "a frame late" (longest frame 4,817 µs) and 100 late frame entries. Control on the same emulator session: the released Glitchbox 0.1.0-experimental failed the same self-test ("a core over 90 %, a frame late", 57 late entries, the brake on), so this is octemu not keeping up with the self-test's load, not evidence about either module. Steps 8 (soak: octemu has no USB MIDI port) and 9 (cost: emulator load figures are not the unit's) were not run.
- `device:price` in octemu (emulator figures, not the unit's; every run listed): on the fixture pattern (stock 54 % frame, 68.8 % longest frame) at rest +0.1, +0 and -0.3 points, in use +0.3, +0.1 and -0.4. With a trig every four steps on T1-T6 (stock 81 % longest frame) at rest +1.3 and +0.8, in use -0.5 and +3.1; the last run's 3.1 is the listed price. The instance curve on T1, T3, T6, T7 read -12.4, -12.4, +0 and +3.4, booked first 3.4, each 3.4 (`evidence/frame-cost.json`); admitted on the empty and the medium pattern, nothing dropped. The cost at rest over 0.2 points is excused by the owner's `release-cost` waiver for this version.
- `pick:` by name could not read the chooser's names (the module's descriptor sits above this twin's 0x40d00000 MEM window); the key pick works.

## On the unit

Not tested: the owner waived the hardware run for 0.1.0-experimental on 6 December 2026 (sdk/approvals/scat-johnson-build-approval.json). Aliasing: not tested (pitched repeats read the ring linearly interpolated at 2, 1.5, 0.75 or 0.5 times speed with no anti-alias filter).

## Test procedure on the shipped package (4f834c3e)

`npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --no-unit --no-emulator` (no unit: owner waiver; the octemu emulator runs above used package f8ba7e07, the same DSP code with an earlier recipe). Steps 1-4 passed; 5-10 not run; 11-12 by hand: the owner played it in octemu.

### Test procedure: scat-johnson 0.1.0-experimental, 2026-12-06

Build: revision `fdbe9a72b05f`, package `0.1.0-experimental.mwrm` SHA-256 `4f834c3e022514b63a96784ad58c5149132d1f7a2bcdbee2fcc56aa772f6665f`. `npm run test:procedure -- scat-johnson --package public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --no-unit --no-emulator --out /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship`, 31 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- scat-johnson` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- scat-johnson` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | not run: left alone with --no-unit | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` |  |
| 7 | Scripted unit pass | unit | not run: left alone with --no-unit | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/device-test.md /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm` |  |
| 8 | Soak | unit | not run: left alone with --no-unit | `node scripts/device.mjs try /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --log /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/part-start.json` |  |
| 9 | Cost on the unit | unit | not run: left alone with --no-unit | `npm run device:price -- --share /tmp/modwerk-share.sock --out /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 /Users/jannikassfalg/coding/modwerk-worktrees/scatter-fx/public/octatrack-modules/scat-johnson/0.1.0-experimental.mwrm` |  |
| 10 | Put back | unit | not run: left alone with --no-unit | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /private/tmp/claude-501/s/701084909427/scratchpad/procedure-ship/part-start.json` |  |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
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

Not tested on a unit: left alone with --no-unit.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").
