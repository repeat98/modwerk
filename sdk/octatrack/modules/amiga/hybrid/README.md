# Amiga hybrid source prototype

This is a development build for two interpreters. Amiga keeps FLEX playback, timing, START, page lookup and interrupted fades on the ColdFire. The DSP blends ordinary grain overlaps, reduces the sample rate and word length, and applies the LED filter. It returns the processed packet to the source chain so FLEX can repitch it. The design takes no FX slot.

**Hardware is blocked.** The current Octatrack base and its 0.8.11 development snapshot admit Analog BD alone at DSP site 5. There is no Amiga controller binding, engine packager or approved state allocation. A normal build of this branch still produces the 0.3.0 ColdFire assembly. It cannot test the hybrid. Do not send the test image, its tagged packets or its scratch addresses to a unit.

## Reproduce from the Modwerk root

Use Python 3, m68k-elf GCC (tested with 16.2.0), C++17, the SDK DSP assembler and disassembler, and a built Octabam emulator. The C++ harness reuses the CMake Makefile flags and libraries for `ot_tapeecho_cpu_test`. Set `OT_EMU_BUILD` if the build is outside `~/.cache/modwerk-upstream/octabam/out/emu`.

```sh
M=sdk/octatrack/modules/amiga
python3 -B "$M/verify.py"
python3 -B "$M/hybrid/run.py" --frames 6000 --report /tmp/amiga-hybrid.json
```

Check the base separately with `python3 -B "$M/hybrid/check_base.py"`. A nonzero exit reports missing declarations. This check is read-only. Even a pass would still require an actual package, placement tests and hardware qualification.

## What was measured

The harness compiles `amiga.c` twice, once normally and once with `AMIGA_HYBRID_BENCH`. It runs the ColdFire START and render callbacks and models the stock FLEX calls. The DSP56300 interpreter receives the entire track record each block. It gets no packet lengths from the host. The comparison ends before stock repitching. FLEX looping and reader counts are simplified, and PCH uses the test pitch in the model. The sounds are synthetic.

All 27 scenarios ran for 6,000 blocks each. Every one of the 6,496,582 channel words matched, along with reader positions and START counts. The tests cover forward and reverse, changing controls and stretch modes, 16- and 24-bit sample pages, mono and stereo, both buffer banks, empty calls and up to three segments per packet. Register sentinels, adjacent voice state, other source signatures and packet boundaries are checked on each applicable path.

| Per 16 output samples | 0.3.0 ColdFire | Hybrid ColdFire | Saved | DSP mean | DSP peak |
|---|---:|---:|---:|---:|---:|
| Default | 1,006 | 448 | 55.5% | 747 | 755 |
| SYNC at 115 BPM against 126 | 1,606 | 816 | 49.2% | 1,109 | 1,477 |
| Pitch +12 | 2,279 | 857 | 62.4% | 1,938 | 2,661 |
| LED | 2,585 | 448 | 82.7% | 2,152 | 2,319 |
| Pitch +12, SRR 16 and LED | 5,343 | 857 | 84.0% | 7,755 | 8,557 |
| Pitch +12, SPD 32, GRN 0, SRR 6 and LED | 5,494 | 908 | 83.5% | 7,535 | 8,355 |

[Machine-readable results](results.json) give mean and peak instruction counts. The counts measure work on different processors and cannot be added. They exclude the real transport, stock routines and base dispatcher. The highest observed DSP block was 8,660 instructions. A worst-case cycle budget remains to be established. The controller test ELF uses 15,726 bytes of code and data plus 2,128 BSS bytes. The DSP assembler and round-trip check covered 722 program words.

## Frame contract under test

The controller uses the first 304 bytes of a 336-byte record for FLEX packets. It reserves two 16-byte commands at offsets 304 and 320. Each carries BITS, LED, SRR and note reset, overlap count, phase and step. During a blend the previous grain fills the low halfwords of the new one. An interrupted crossfade stays on the controller. A new note resets the rate clock and sums but retains filter history.

The first ring position has a zero high half in the FLEX model. The controller marks it with `0x4d00` for packet one or both, or `0x4e00` for packet two alone. The low byte gives the second packet offset in 16-bit words, zero if absent. The DSP clears the marker and returns through the chain. The scratch memory, table initialization and track selection follow the test fixture in `observer.h` and `dispatch.asm`. They claim no real DSP memory.

## Before the home test

1. Obtain separate source-chain support for Amiga on both cores. Assign a feature, controller binding, per-core X memory and a package builder. Verify the return-to-stock path and the ABI 10 exit contract, relocation, table initialization, register preservation and admission. No base changes are included here.
2. Prove the 304-byte bound, marker isolation and low-halfword transfer on the real frame builder, including skipped renders, mixed ownership, retriggers, maximum rates and any stale second packet. The bench aborts on rejected records. A device controller needs a safe fallback before packing whenever the full record cannot be guaranteed.
3. Build the matching controller and engine together. Record both hashes, establish a conservative cycle bound and test placement and coexistence before a RAM trial.

## Home test on the compatible development setup

- Back up the project and record the starting module set. Compare 0.3.0, hybrid and 0.3.0 again with the same project, sample, pattern and levels.
- Start with one track at the defaults. Repeat with +12, short grains, SRR and LED, then with two and four instances across both cores. Check an ordinary FLEX neighbor and Analog BD with the same FX.
- Test START, slices, reverse, loops, recorder sources, mode changes, locks and LFOs. Listen for clicks, stuck notes, pitch drift or altered FX. Capture audio separately from timing.
- Record frame time, longest block, skipped renders, both DSP meters and remaining FX headroom. Check saving, reopening, Keep, a power cycle and removal only after the RAM trial passes. Restore the original set. Leave the admission price unchanged until the unit measurements are available.
