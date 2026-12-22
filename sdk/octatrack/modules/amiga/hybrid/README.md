# Amiga hybrid source prototype

The prototype runs in two interpreters and in a private RAM package. Amiga keeps FLEX playback, timing, START, page lookup and interrupted fades on the ColdFire. The DSP blends ordinary grain overlaps, reduces the sample rate and word length, and applies the LED filter. It returns the processed packet to the source chain so FLEX can repitch it. The design takes no FX slot.

The separate Octatrack base draft provides an opt-in RAM trial. Use its [build instructions](https://github.com/repeat98/modwerk/blob/base/octatrack-next/sdk/machines/octatrack/module-adapters/AMIGA_TRIAL.md) with this source. The published base still runs the ordinary ColdFire version. The hybrid needs the paired controller, package and development base. Keep the two checkouts separate.

## Reproduce from the Modwerk root

Use Python 3, m68k-elf GCC (tested with 16.2.0), C++17, the SDK DSP assembler and disassembler, and a built Octabam emulator. The C++ harness reuses the CMake Makefile flags and libraries for `ot_tapeecho_cpu_test`. Set `OT_EMU_BUILD` if the build is outside `~/.cache/modwerk-upstream/octabam/out/emu`.

```sh
M=sdk/octatrack/modules/amiga
python3 -B "$M/verify.py"
python3 -B "$M/hybrid/run.py" --frames 6000 --report /tmp/amiga-hybrid.json
```

From the generated trial checkout, check the base with `python3 -B "$M/hybrid/check_base.py"`. A nonzero exit reports missing declarations. This check is read-only. Even a pass would still require an actual package, placement tests and hardware qualification.

## What was measured

The harness compiles `amiga.c` twice, once normally and once with `AMIGA_HYBRID_DSP`. It runs the ColdFire START and render callbacks and models the stock FLEX calls. The DSP56300 interpreter receives the entire track record each block. It gets no packet lengths from the host. The comparison ends before stock repitching. FLEX looping and reader counts are simplified, and PCH uses the test pitch in the model. The sounds are synthetic.

All 27 scenarios ran for 6,000 blocks each, four times: a frame writes only the low 16 bits of a record word, so the DSP reads `$03` above them since stock's boot upload, and the runs use `$00`, `$03`, `$80` and a random byte there. Every one of the 25,986,328 channel words matched, along with reader positions and START counts. The first 0.3.2 build compared its tag with that byte in place, so with `$03` it returned before the mix. The tests cover forward and reverse, changing controls and stretch modes, 16- and 24-bit sample pages, mono and stereo, both buffer banks, empty calls and up to three segments per packet. Register sentinels, adjacent voice state, other source signatures and packet boundaries are checked on each applicable path.

| Per 16 output samples | 0.3.0 ColdFire | Hybrid ColdFire | Saved | DSP mean | DSP peak |
|---|---:|---:|---:|---:|---:|
| Default | 1,006 | 676 | 32.8% | 781 | 789 |
| SYNC at 115 BPM against 126 | 1,606 | 1,120 | 30.3% | 1,143 | 1,511 |
| Pitch +12 | 2,279 | 1,225 | 46.2% | 1,972 | 2,695 |
| LED | 2,585 | 676 | 73.8% | 2,189 | 2,389 |
| Pitch +12, SRR 16 and LED | 5,343 | 1,225 | 77.1% | 7,856 | 8,686 |
| Pitch +12, SPD 32, GRN 0, SRR 6 and LED | 5,494 | 1,276 | 76.8% | 7,635 | 8,461 |

[Machine-readable results](results.json) give mean and peak instruction counts. The numbers include staging and publishing both commands under one lease. The interpreter models the two loader calls. It excludes the real lock cost, base dispatcher and stock routines. The two processors run separately. Their instruction counts cannot be added.

The busiest block of these runs executed 8,826 DSP instructions, and a record filled to its end (36 stereo frames, all blended, LED on, the dearest SRR) 9,896, or 619 a sample. The private package reserves 768 executed instructions per sample before the loader applies its safety factor. The base keeps the normal CPU charge for a machine that still runs FLEX. The descriptor leaves the CPU price unset pending hardware measurements. The hardware test must establish actual timing and usable track count.

## Frame contract under test

The controller uses the first 304 bytes of a 336-byte record for FLEX packets. It reserves two 16-byte commands at offsets 304 and 320. Each carries BITS, LED, SRR and note reset, overlap count, phase and step. During a blend the previous grain fills the low halfwords of the new one. An interrupted crossfade stays on the controller. A new note resets the rate clock and sums but retains filter history.

The first ring position has a zero high half in the FLEX model. The controller marks it with `0x4d00` for packet one or both, or `0x4e00` for packet two alone. The low byte gives the second packet offset in 16-bit words, zero if absent. The DSP clears the marker and returns through the chain. Site 5 runs Analog BD first if present. Amiga always returns for stock repitching. Feature 16 owns X:$3700 through $383f on each core, just below the stream buffer. Four voices have 24 words each. The rest holds saved registers and lookup tables.

Commands and overlap samples wait outside the record until the final call. The write lease covers just the copies and the marker, written last. A refused lease, oversized record or occupied high half leaves the record untagged and arms a reset on the next accepted frame. The interpreter checks these cases and failure of the lease release.

## Paired development test

The private builder checks the sites and both lease return addresses, rebuilds the controller with the base symbols and proves DSP relocation at the loader's check addresses. The USB emulator accepted Amiga alone and with Analog BD using a copy of the test card. The 28-second single-package trial and the six-second set trial rolled back. The emulator reported high CPU during the single trial. See [the capture record](../TESTING.md). These checks cover installation and rollback. The modeled reader remains the basis for the sound comparison.

## Home test on the compatible development setup

- Back up the project and record the starting module set. Compare 0.3.0, hybrid and 0.3.0 again with the same project, sample, pattern and levels.
- Start with one track at the defaults. Repeat with +12, short grains, SRR and LED, then with two and four instances across both cores. Check an ordinary FLEX neighbor and Analog BD with the same FX.
- Test START, slices, reverse, loops, recorder sources, mode changes, locks and LFOs. Listen for clicks, stuck notes, pitch drift or altered FX. Capture audio separately from timing.
- Record frame time, longest block, skipped renders, both DSP meters and remaining FX headroom. Check slices, retriggers and maximum rates for skipped packets. Stop, return the tracks to FLEX and allow the trial to roll back. Never flash or Keep this build.
