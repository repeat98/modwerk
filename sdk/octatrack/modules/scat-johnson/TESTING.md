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
