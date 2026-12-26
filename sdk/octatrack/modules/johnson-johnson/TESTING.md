# Johnson Johnson 0.1.2-experimental

## The same sound for fewer DSP cycles, 25 December 2026

The tables down to "On a unit" come from the DSP emulator and the chip's cycle model on a Mac. The unit runs of this version follow them. Results under the older headings belong to 0.1.1 and 0.1.0.

| | 0.1.1 | 0.1.2 |
| --- | ---: | ---: |
| Cycles a sample in the chip model, dearest block with a trig split | 444.1 | 270.7 |
| The same without a split | 410.6 | 226.9 |
| Executed instructions, dearest case with a split | 247.3 | 171.4 |
| Instructions a sample the package books | 255 | 176 |
| Program words on each core, code and tables | 1,103 + 1,069 = 2,172 | 906 + 607 = 1,513 |
| X state an insert, in words | 32 | 52 |

The model is `sdk/cycle-scan/interlock_scan.py`. The dearest block was picked from 1,200 blocks of every TYPE with noise, near silence and silence, with moving controls and with splits at 1, 8 and 15. DICE choosing SHFT is the dearest in both versions.

What changed in `engine.asm`:

- One sample loop serves all effects and the dry fade.
- The all-pass coefficients of SHFT sit in X memory beside their states, copied there by `init`. This is the larger state.
- SHFT and FM read the OS's 1,024-point sine at X:$6c00 where it stands, as Vibrato and Tuned Comb do, and take one first-order step from the point below. The module's own 257-word sine is gone.
- The reciprocal table of GATE is a division, once a block and only when ENV is off centre.
- The hold curves are packed. The hashes, the grid and the vowel filters are as they were.

Eight copies on one core come to 2,166 of the 3,120 cycles T5–T8 have for effects in the model, and are booked at 2,464. The effect still needs a stream lane for each copy and the unit has eight, so eight is the most over both cores together.

### The OS's sine

On the owner's OS 1.40C (MAIN `164f3122…`) the 1,024 words at X:$6c00 are the same on both DSP cores and equal a computed rounded sine, `round((2^23 - 1) sin(2πi / 1024))`, without a count of difference. The checks use that formula. No word of the OS is in this repository. In a static read of both payloads the OS only reads this range. The DSP sources of base 0.8.11 and its site list neither move nor write it, and an insert's state block ends below it. No trace on a unit confirms this.

### Host results

Run `python3 -B verify.py`, `python3 -B test_dice.py` and `python3 -B perf.py` from this folder. All pass, `verify.py` with 172 gates.

- **VOWL and DECI are 0.1.1 bit for bit.** `verify.py` compares 28 renders of each. A separate run compared the published 0.1.1 engine in 20 renders of 5,000 blocks with moving controls, four input levels, splits and both cores.
- **ENV and GATE are 0.1.1 bit for bit.** The gain target matched at 66,048 positions over every GATE, 43 values of ENV and 12 phases each.
- **SHFT and FM differ by about 80 dB below the wet signal at worst.** By calculation 0.1.1's sine is always low, by an error of up to −82.5 dB, and the new one always high, by up to −94.5 dB. A carrier that stands at one phase can hold both errors, −80.5 dB together, so no sine nearer the true one could promise 84 dB. SHFT's carrier stands when AMT goes to zero during a hit: at SEED 11, DENS 127, HZ +440 and MIX 127 a 440 Hz tone at half scale read −80.55 dB after AMT went from 100 to 0. `verify.py` holds this case to −80 dB.
  - 2,000 random settings at MIX 127 with full-scale inputs, against the published 0.1.1: the worst were −84.2 dB in SHFT and −84.4 dB in FM, leaving out differences below two 24-bit counts RMS.
  - Another 1,200 renders jumped AMT or DPTH during a hit: the worst were −80.2 dB in SHFT and −84.3 dB in FM, leaving out differences below four counts.
  - The smallest differences read worse as a ratio, down to −67 dB on a hit at −91 dBFS. In no render did the RMS difference pass −80 dB of the wet signal by more than one count.
  - The loudest difference in these renders was −84.3 dBFS RMS. The largest single sample was 777 counts, −80.7 dBFS.
  - The sine is the only cause: with the old sine and its rounding put back, 60 renders of 5,000 blocks, DICE included, equal the published 0.1.1 bit for bit.
- `verify.py` holds that reference by the SHA-256 of 112 renders taken from the published 0.1.1 engine, so a later edit cannot move both sides unseen.
- State dirtied from two seeds changes nothing in any TYPE. Nothing above word 51 of the insert's state is written. M1, which wraps the sine, is linear again on exit.
- Eight instances with moving controls ran for four seconds without a clobber or a stray write.
- Planted faults fail the gates: M1 left modular, an all-pass coefficient one count off, the GATE reciprocal not rounded, an unproven product form, a state pointer four words on.
- **Instruction forms.** Every product is a signed form of the source gate, whose rule is unchanged. A search over the disassembly found each operation (register names aside) and each parallel move in the OS's own DSP code or in a module that has run on a unit. As a whole pair, eleven instructions are in neither the OS nor the DSP source of another released module. The emulator cannot prove those. The others were matched by source: whether each of those code paths ran on a unit was not checked.

Memory: each core shares 1,513 program words, 4,539 bytes. Both together, the unchanged 9,268 byte ColdFire image, 304 bytes of stack allowance and 52 X words per insert across eight inserts total 19,898 bytes. No Y delay line.

### Package

The isolated build and `npm run octatrack:module-packages` give a 15,962-byte ABI 9 package, SHA-256 `2764785034f36788fed86c6f8b24063522ef6b6877fcf31fd1bf2ffce7b894b9`. A second build with `-- --check` is identical, as are the other 87 packages. Its 9,268 bytes of ColdFire code, pages and controls are 0.1.1's byte for byte, and so is its module handle, so a saved slot finds the same effect with the same parameters. Loading such a project was not tested. `npm run modules:compat` passes with all 88 active modules. The screenshots are 0.1.1's.

### On a unit

25 and 26 December 2026, on the owner's Octatrack MKII, OS 1.40C, RAM-booted on development twin `09e5b12b` of base 0.8.12. The release package (`2764785034f3`) ran in unsaved trials on an empty bank with every track muted, samples on all eight tracks. No run left a crash or stall record or skipped a frame.

| Case | Result |
| --- | --- |
| Self-test | passed, five times |
| Every TYPE on T1 and T5 FX2, DENS and MIX 127, two knobs turned while it plays | VOWL, DECI, SHFT, FM and DICE ran on both cores. Longest frame 85.9 % |
| Eight copies on one core, DICE with DENS and MIX 127 | all eight admitted on T1–T4, and on T5–T8. DSP peak 50.4 % and 58.8 %, longest frame 87.6 % |
| 40 Part changes while playing, between eight on T1–T4 and eight on T5–T8 | no stop, longest frame 87.0 % |
| DSP load of one copy | +2 points on its core at the default settings. 0.1.1 was not read beside it |
| CPU price | 0.7 % of a frame in use, 0.1 at rest ([record](evidence/cpu-price.json)) |
| Copies on T1, T3, T6 and T7 | the longest frame grew by 4.9, 6.0, 6.4 and 7.4 points ([record](evidence/frame-cost.json)). Single readings of that figure scatter by a few points |
| Recording against 0.1.1 over USB, one copy on SHFT and one on FM | compared one step at a time, two takes of each version. Trigs fall on different fractions of a sample from bar to bar, and the effect then differs in either version. Where they fell alike, 27 % of the SHFT steps and 46 % of the FM steps, the versions differ by up to −85 dB below the signal, as the emulator says. Two takes of the same version matched in 23 % and 43 % of the steps |
| Pictures | taken again with this version |
| Saved project with 0.1.1 settings, power cycle, long soak, MKI | not tested |
| Listening by ear | not tested |

---

# Johnson Johnson 0.1.1-experimental

## DICE decimator

The report was crackling and severely crushed slices when DICE chose decimation. On 20 December 2026 the stock-free build from `d790a67752c4d23cb4e4e9eb1c0189e3df5ff1a1` produced a module for both inserts. The public-format package for the procedure has SHA-256 `038341ceed6f5f6ef60cba2e3263cc2d3420c5401fd3681841e98b00a5773fb4`. The private package `9961ff3a` has the plain loader header. Only the public-format package is intended for qualification.

```sh
npm run test:procedure -- johnson-johnson --published --no-emulator --soak-seconds 60 --soak-pc-channel 11 --scene 'MKII 1.40C, bank C Part 1, C02 empty, C01 medium, T1 T3 T6 T7 FX2' --price-base d324c269b61c1a20
```

The DICE choice is unchanged. P4 and P5 could quantize an entire quiet event to zero interspersed with abrupt, loud jumps on peaks. The longest P6 hold could reach 155 samples. DICE now keeps a six-bit minimum and limits the sample interval to 20. The input before sampling and the output after it are smoothed according to the original quantization step, longer holds and high effective MOVE. The maximum stored countdown on entry from direct DECI is 19 additional samples. A zero held sample can clear a rounding residue up to five counts. No control, timing, slot or stream changes.

### Host results

Run `python3 -B test_dice.py`, `python3 -B verify.py` and `python3 -B perf.py` from this folder. The first uses seed 11, step 14, EVEN, DENS and MIX 127. The source is assembled with its own tables and synthetic stream input.

| Case | Check and result |
| --- | --- |
| Quiet input | At 10% peak, 220 Hz, MOVE 64, the old P4 and P5 returned silence. All seven now give RMS between 0.064 and 0.071 of full scale on the longest hold phase. Direct 2BIT still returns silence at that level. |
| Long holds | On a 75% peak 440 Hz tone at maximum MOVE, P6's largest settled one-sample jump fell from 0.789 to 0.078 of full scale. Both cores matched, including a split after one sample. |
| Abrupt attack | High MOVE, short initial holds on P6 and P7, ±80% square. Largest one-sample changes below 20%. |
| Live TYPE edit | Switch P6 DECI to DICE after 16 samples. By sample 128 the output fell below 0.1% instead of retaining a loud sample. A long hold followed by silence reached exact zero for both polarities. |
| Other sounds | 224 stereo comparisons to 0.1.0 matched exactly across the four direct types, all seven programs, four phases and both cores with different depths and splits. The original DICE assignment and all 49,920 placement checks passed. |
| Musical comparison | Original preview loop, same gain and a synthetic 120 BPM timeline. In repeats of the isolated DICE decimation pick, P5 at MOVE 76 cut the biggest sample jump from 0.531 to 0.269, P6 at MOVE 102 from 0.496 to 0.161. This is a host render. |

Another comparison took 84 windows of 4,096 samples from the preview loop at seed 11, EVEN, DENS and MIX 127, step 14. With NumPy default_rng(108), each window drew a phase from 0 to 32,767, a random start in the two-second bar, gain from 0.12, 0.25, 0.5 or 1, then MOVE, BEND and VARY from 0 to 127. Program cycled through all seven and split position through 1 to 15. The median largest single-sample jump fell from 0.118 to 0.045 of full scale. Of the 72 previously audible windows, 57 had a smaller maximum jump and 15 stayed level. The remaining 12 were silent on the old version and audible on the new one. The two cores agreed on every window with no guard or register failures.

### Audio checks

The [0.1.1 test preview](https://github.com/repeat98/modwerk/blob/e2896d1b53a1eceb7215887ea50b77f94085d494/sdk/octatrack/modules/johnson-johnson/media/audio-preview.json) used the same original two-second loop and the current DSP. The two DICE bars at 18 and 20 seconds changed. At 192 kbit/s the decoded MP3 peaked at −3.35 dBFS with no clipped samples.

For the signal audit, render the plan from `npm run fx:audit -- plan DIR` with `G.render_fx_audit` from `verify.py`, `knobs(TYPE=4,VOIC=4,DENS=127,MOVE=127,MIX=127,MODE=0)` and `asm.image(extra=TABLE,x=stream(13,6144))`. Compare using `npm run fx:audit -- check DIR RENDERS`.

On that P5 DICE hit, the DC under a tone fell from −34.0 to −60.5 dBFS at 1.5 s for −60 dBFS input bias. The idle test ended at digital silence, with no samples on the rails in the tone tests. All eight tones still exceed the default −60 dBc aliasing threshold. Folding is part of the rate reduction. The worst ratio fell from +57.2 to +30.7 dBc on the −12 dBFS, 9.1 kHz input, whose remaining fundamental is −84.9 dBFS. The ratio alone is sensitive to attenuation of that fundamental.

### Resources

The host measured a peak of 247.3 instructions per sample in DICE choosing SHFT over silence, still within the 255 reserved. The DICE decimator measured at most 121.7 across P4–P6, all 16 split cases and both cores. The eight-track stress run reached 987.5 and 956.1 with zero guard or register failures. The previous stress recipe and ColdFire accounting below still apply.

The 1,103 code words include loops of 122, 14 and 281, a dry mixer of 18 and an interpolation helper of 20. The largest loop with the mixer and two interpolations spans 339. The 54-word decimator arm excludes the longer FM and SHFT paths, so at least 52 words are mutually exclusive. This leaves 287 per sample. The other 648 words plus two hashes, three coefficient lookups, 32 init writes and two clears fit in 800 per call. This gives 16 × 287 + 2 × 800 = 6,192 per split block, 49,536 of 49,920 for eight on a core. This conservative model excludes stalls.

Each DSP core shares 1,103 + 1,069 = 2,172 program words, 6,516 bytes. Both together, the unchanged 9,268 byte ColdFire image, 304 bytes of stack allowance and 32 X words per insert across eight inserts total 23,372 bytes. No Y delay line. The input history reuses private X state. The controller and tables are unchanged.

### Release tests on the Octatrack

On 20 December 2026 the MKII ran OS 1.40C, Modwerk 0.8.10 development base `d324c269b61c1a20` in RAM. The procedure used clean revision `e2896d1b53a1eceb7215887ea50b77f94085d494` and the public package `038341ce` above. A separate `npm run octatrack:module-packages -- --check` rebuilt the same bytes. The old project settings still address the same 12 parameters in both slots. No change to persistent storage or the seed map. The intentional sound correction is limited to the decimated hits in DICE.

| Step | Result |
| --- | --- |
| 1–4 | Procedure doctor, 88 active Octatrack modules, all 3,828 pairs and the full set, package identity and the cost model passed. |
| 5 | Optional rehearsal omitted. Separate UI rehearsal on the same MAIN image and package using the MKII emulator without DSP audio. The four published captures were taken on hardware. The emulator with DSP did not acknowledge the upload. The UI session closed before its rollback was confirmed. Neither run counts as hardware evidence. |
| 6 | Left the modified Part on E01 intact and tested on the clean C02 Part 1. Stopped, T4 focused, T1, T5 and T6 muted. |
| 7 | The self-test passed, 1/1 intact and running. T1 and T5 FX2 were admitted in 172 and 114 ms. With the effect on all eight tracks, CPU reached 58.7% and the DSP peaks were 59.8% and 62.3%. All 12 Part switches ran their expected effects within three seconds. The inventory matched after rollback. |
| 8 | Seed 708807225. The soak passed 1,200 operations in 62 seconds with a CPU peak of 52.4%. No MIDI program change was observed on channel 11. |
| 9 | Replacing DELAY on T1 FX2 on C01 added 0.7 points to the mean frame interrupt. The CPU meter was 1 point lower. With no active instance the changes were 0 and +0.2. The longest frames at 0–4 instances measured 89.2%, 89.6%, 92.3%, 91.1% and 92.5%. Empty and medium admission reached 77.0% and 91.2% with zero drops or stalls. See the [price](evidence/cpu-price.json) and [frame cost](evidence/frame-cost.json). |
| 10 | Back on C02 with the saved Part bytes, mutes, T4 focus and initial development inventory. Steps 1–10 took 504 seconds. |
| 11 | A separate timed panel trial tested both slots on T2 and T7. The hardware screenshots in the gallery show the T2 pages. See below. |
| 12 | No fresh listening verdict on this version. The author's previous hands-on report describes an earlier build. |

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| Different cycle lengths | Cross-talk between slots | T2 FX1 GIBR with negative ENV and 15 steps, FX2 DICE with 64 | Both playheads and lengths visible separately. |
| Harsh settings | Lost hits, overload or state leakage | Turn P7 through P4 on T2 FX2, raise MOVE, DENS and MIX to their maxima, change MODE, BEND, GATE and VARY. Play P5 and P6 again. | The controls and grid tracked the edits. No skipped render. The signal comparisons above are offline. |
| Live TYPE edit on the other core | A long hold persists | T7 FX1 DICE with a different seed, FX2 8BIT at maximum HOLD into DICE P6 during playback | Both T2 slots retained their programs, settings and grid lengths. |
| Pattern change | Missing slots or skipped renders | Play all four inserts on C01, return to C02 | All four selections held. Longest frame observed 92.2%, no skips. The first cumulative late-entry read showed two waits. Subsequent windows read zero, including the live TYPE change. |
| Audio capture | Clicks, skipped blocks | Try a four-second MAIN and CUE USB capture | The recorder reported Octatrack not found. Hardware audio, timing by ear, scene sound and recording are unverified. |

The timed 183-second panel test logged 4,274 cumulative USB refusals and no new crash, stall, freeze or skipped track. After rollback C02 Part 1 matched the saved copy.

### Saved install and removal

```sh
npm run device:qualify -- --writes-ok --testing-entry run.md public/octatrack-modules/johnson-johnson/0.1.1-experimental.mwrm
```

The same MKII, base and package passed. T1 and T5 FX2 were admitted in 172 and 115 ms. Their peaks were 41.9% and 46.1%. All eight playing reached 62.3% CPU with DSP peaks of 65.2% and 67.3%. All 12 Part switches ran the expected effects within three seconds. Uninstall passed, leaving the development inventory and saved set empty.

The scratch Part was clean after reload. We returned to E01 and compared all four working and saved Part digests, the selected Part, track and mute settings to the starting record. They matched, including the unsaved edits. After returning to the 0.8.10 release base `0541c8f4461502ac` in RAM, the 23 backed-up modules were restored in order. The base, whole-set digest and every handle matched the start. The unit reported 23 saved, 23 live and nothing missing. No project save and reload, hardware reboot with the patch installed, forced crash or physical listening verdict.

---

# Johnson Johnson 0.1.0-experimental

## Build used for the listening trials

The 20 December 2026 run used revision `9e5407edcda43422fa5986eba66e65d103870391`, 0.1.0-experimental, USB package SHA-256 `788523731584db68581273736c7f727668f87a26b17fe269e7899057d1d3914e`. The following command builds the 17,940-byte package from the repository root.

```sh
npm run module:dev -- johnson-johnson --build-only --slots both --state 32 --cycles 255 --cycles-kind executed --out /tmp/johnson-johnson.mwrm
```

The program takes 2,069 DSP words per core, including 1,069 table words for the voices, sweep curves, envelope, carrier tuning and phase interpolation. Each slot takes 32 X words and no Y delay line. At eight instances the two cores hold 4,138 P and 256 X words in total. The ColdFire payload is 9,036 bytes with 69 relocations and zero BSS. Each of the 16 possible insert addresses has its own grid state. The stream pool has eight shared lanes, with one lane per active insert for step, phase and fill. No private clock or stock patch sites.

## Library build

The release candidate uses revision `0d5f71840e44dc9a3d9a2de98bb2f623fbbd7e4d` and package SHA-256 `6abec8cd8729483888dc5caf43f1d5f43fee8881f3bd233009a40ee21850cad2`. The isolated build and `npm run octatrack:module-packages` produce an 18,208-byte ABI 9 package for both slots. It includes the stream controller, program area requirement, 2,077 DSP words per core and 9,268 bytes of ColdFire code and data. Its payload after the 80-byte header matches a fresh private build after the 76-byte header.

```sh
npm run test:procedure -- johnson-johnson --published --no-emulator --soak-seconds 60 --soak-pc-channel 11 --scene 'MKII 1.40C, bank C Part 1, C02 empty, C01 medium, T1 T3 T6 T7 FX2' --price-base c958a69785bc82e2
```

The review found that increasing swing while changing speed could reopen a closed hit. The previous gate now stretches only its remaining phase. The live edit test failed on the previous build and passed on all 49 pairs of speeds with swing increasing from zero to 30. The page renderer now checks a single read of each live selector.

With a centred ±0.9 square wave, minimum HOLD and full MIX, 2BIT and 3BIT introduced offsets of −0.25 and −0.125 of full scale. Quantizing the magnitude before restoring the sign reduced the average error across 8,192 samples to at most half a count in all seven programs. The 22-second demo WAV matched the earlier render byte for byte. The two ten-minute listening trials below predate these fixes.

## Host checks

From this folder run `python3 -B generate.py --check`, `python3 -B verify.py` and `python3 -B perf.py`. All passed.

- The paired test drives the actual fill callback twice per track at different cycle lengths. It alternates call order, runs for 130 steps and checks the FX1 and FX2 grid positions, live STPS and both pages' Part offsets on every track.
- In a second host check we placed the two DSP instances at their actual state indices (1 + 3 × position for FX1 and 2 + 3 × position for FX2). Each pair had two separate synthetic lanes. We sent step 3 to one side and STOP to the other, then swapped. The active side matched an isolated render and the other was stereo dry in all 64 cases across both cores, four positions and splits at 1, 7, 15 or none. No stray writes or clobbers.
- The ColdFire C code ran against synthetic clock inputs. The tests covered seven speeds, swing, transport reset, counter wrap, 4,096 pairs of track and cycle lengths and the event pixels under the playhead.
- The C map and the assembled gain decision matched at 49,920 positions over the three modes and every cycle length. RAND at SEED 11 and DENS 44 picked steps 3, 4, 5, 9, 11, 14 and 16 of 16.
- Stereo comparisons passed on startup with no lane, transport stopped, MIX zero, DENS zero and after closing the mix. A closed gate passed the input at the tested edge. Silent input stayed silent. Both dirty-state seeds gave the same output. The BABY decay test peaked at 102 counts in its last 1,024 samples. DECI, SHFT and FM ended at zero.
- All seven voices produced distinct renders. A held phase across 64 positions produced 18 different GIBR outputs from the 20-entry vocabulary. The comparison also checks VARY, split triggers, parameter fractions and both DSPs under automation.
- Each of the four effects produced seven distinct programs. The five TYPE positions passed the stereo dry, MIX zero, missing lane and silent source checks. Each of the 12 changes between effects matched a fade to silence followed by a clean start after 176 samples, at full mix and with 16-sample blocks.
- At 32 positions in EVEN with DENS 127, DICE matched a separate effect render at every hit. Repeating each position gave the same output. All four effects appeared. The envelope matched the target within 0.000001 at 256 points over GATE 0, 15, 63 and 127 and eight settings of ENV.
- A second offline render used an original drum loop at 120 BPM. The reference for the chosen sound was an 18-second render of the same effects. After correcting the idle tail, a rerender of that comparison was byte-identical. The 0.1.0 test preview added two GIBR bars and ended with DICE at MIX 127. The [original preview recipe](https://github.com/repeat98/modwerk/blob/772fa344fed2dfcbb671ea5d7a74a12679793e01/sdk/octatrack/modules/johnson-johnson/media/audio-preview.json) records the source and settings. After decoding, the peak was −3.20 dBFS with zero clipped samples.
- A separate check across all seven DICE programs repeated the same assignments at the default hits for SEED 11. In order they were VOWL, SHFT, FM, FM, SHFT, DECI and FM. D, E, ENV, and VARY each changed at least one render of every effect.
- At MIX 96 the gaps were stereo dry, at 104 three quarters, at 112 half, at 120 one quarter and at 127 silent. At 127 all five settings isolated the mono wet output on hits and muted the gaps and closed gates. With no lane or a stopped transport each returned dry from fresh state. Checks against the earlier build covered 40 stereo VOWL renders with ENV at centre at MIX 0, 1, 44, 86 and 96. These matched the MIX prototype exactly.
- The two-slot audio check passed the output of a 15-step GIBR instance through a 16-step 4BIT instance for three bars. The changed steps recurred at their respective cycle lengths.

An additional GIBR check rendered 1,024 samples of `G.noise(1024, .2, 9)` from fresh state for each of 64 steps at phases 4,096, 16,384 and 28,672, with DENS 127, EVEN, MIX 127 and VARY 0. Across seeds 11, 63, 97 and 5 the three-phase output tuples distinguished all 20 gestures. Replaying every fifth position at SEED 11 gave identical results. Switching to 63 changed 61 of 64 positions.

### Performance on the release candidate

`npm run perf:audit -- check sdk/octatrack/modules/johnson-johnson/evidence/performance.json` passed. The [record](evidence/performance.json) cites the existing SPRING REV reference.

| Check | Result |
| --- | --- |
| Static loop | 4 × 311 words per core counting all arms of the inner loop and subroutine calls, 1,244 of 3,120 |
| Measured peak | 231.6 unsplit and 247.3 instructions/sample with a split, rounded up to 248 for the audit |
| Reference | 248 / 314.19 for SPRING REV, or 79% |
| Stress | Four instances per core, 12 moving controls, dirty state, two seconds of input and two of silence, no clobbers, stray writes or hangs |
| Core peaks in the stress run | 987.5 and 956.1 instructions/sample |

The measured peak came from DICE selecting SHFT on a quiet step. The individual peak readings for DECI, SHFT, FM and DICE were 97.5, 246.9, 127.6 and 247.3 instructions per sample. The loader reserves 255.

### Release accounting

The static DSP model counts program words as instruction slots. It covers the dearest branches and excludes physical pipeline stalls. The 1,008 words at the host's relocated P range 0x2000–0x23ef include 122, 14 and 253 words in the three sample loops. The dry mixer adds 18 words and each sine interpolation adds 20. The largest loop with both interpolations and the mixer spans 311. At least 24 of those words are unreachable on any single sample. The 26-word decimation arm from `jjbh` to `jjtn` skips the longer shift and FM arms and both skip it. The model therefore charges 287 per sample. The union of the remaining words is 581 per call, plus at most two 14-word hashes, three 16-word coefficient lookups, 32 init writes and two 16-word clears. Rounding this up to 760 gives 16 × 287 + 2 × 760 = 6,112 per 16 samples including a split. Eight lanes on one core would take 48,896 of the SDK module allowance of 49,920. This is a conservative instruction model. The executed peak, loader reservation and actual hardware load are separate readings.

The ColdFire stream callback `jj_fill` processes one slot and has no loop or nested calls. In `clock.s` its 656 instructions across all branches include four divisions and five register saves or restores. The static model allows four cycles per instruction, another 64 per divide and 64 per multiple register move, rounded up from 3,200 to 3,328. Eight callbacks give 26,624 of 95,782 whole-frame cycles at 264 MHz for 16 samples at 44.1 kHz. This models the audio callback, excluding other tasks, bus waits and cache misses. The display work runs in the UI task. Its redraw is bounded by 64 hits, four label glyphs per label and 59 × 7 cache bytes copied in either direction.

Both complete DSP programs including their tables take 2 × 2,077 × 3 = 12,462 bytes. X offsets 0x00–0x1f use 96 bytes per insert, 768 across eight. All 16 grid records (1,152 bytes), 472 bytes of LCD cache and the previous-page word are already in the 9,268-byte ColdFire image, including its padding. No heap, BSS or delay allocation. The base supplies the existing audio blocks, transport, LCD surface, fixed stream pool, loader and task stacks. We count a conservative 304 bytes borrowed from those stacks. The fill path takes 76 bytes plus a return address. The largest draw chain uses 156 bytes, up to 36 of pushed arguments, 24 for the glyph and two four-byte return addresses. They can overlap. The total including this allowance is 22,802 bytes. The base's own routines and exception frames are outside it. We did not measure hardware canaries.

### Signal audit

Generate the plan with `npm run fx:audit -- plan /tmp/jj-plan`. Run the following in the module folder. From the repository root, run `npm run fx:audit -- check /tmp/jj-plan /tmp/jj-0` for directories 0 through 4. Each holds step 3 at half phase. VOWL uses GIBR with the high settings in `voice.DEAR`. The others use program 1 at full mix. Here DICE picks WAH. The tests of moving patterns and switches above cover separate risks.

```python
from verify import G, Path, TABLE, assemble, knobs, stream, v

with G.workdir('jj-audit-') as tmp:
    asm = assemble(Path(tmp))
    for k in range(5):
        row = v.DEAR if k == 0 else knobs(TYPE=k, DENS=127, MODE=0, MIX=127)
        G.render_fx_audit(asm, Path('/tmp/jj-plan'), Path(f'/tmp/jj-{k}'), row,
                          image=asm.image(extra=TABLE, x=stream()))
```

All five passed the idle and DC checks. No tone hit either rail. VOWL and DICE passed at the default limits. The other three settings exceeded the −60 dBc relative aliasing threshold for all eight tones.

- DECI deliberately reduces bit depth and sample rate. The default 6-bit test reached +12.4 dBc against the attenuated 9,102 Hz tone. In a separate test, undoing the output smoother and comparing the resulting sample changes against the hold table confirmed the expected intervals at 35 program and phase combinations.
- SHFT moves the reference frequency. A one-second spectrum of an 880 Hz sine confirmed all seven signed shifts. The opposite sideband at those settings was at least 59.9 dB below the wanted one. This checks direction and rejection at that frequency only. The first idle measurement found a residual at −80.1 dBFS. The current build clears its all-pass history after 4,096 consecutive zero samples and reached digital silence.
- FM generates a carrier with its frequency modulated by the input. All seven displayed carriers matched the strongest bins for the 880 Hz input. The original input tone is a poor reference for both SHFT and FM, which can suppress it almost completely. Actual foldover on complex material remains a listening check.

<details><summary>All five signal tables</summary>

Output and DC are dBFS. Harmonics, aliasing and residual are dBc relative to the input frequency in the output.

VOWL

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -20.1      -68.8    -103.9     -88.2    -125.3       0  ok
tone-1100hz-1db             -9.2      -46.7    -113.9     -98.7    -125.3       0  ok
tone-2701hz-12db           -20.7      -69.9    -102.7     -87.8    -125.0       0  ok
tone-2701hz-1db             -9.8      -47.9    -115.9     -98.1    -125.4       0  ok
tone-5301hz-12db           -28.9      -86.5     -90.1     -78.9    -125.3       0  ok
tone-5301hz-1db            -17.9      -64.5     -98.2     -90.7    -124.8       0  ok
tone-9102hz-12db           -33.6     -123.7     -87.4     -74.9    -125.2       0  ok
tone-9102hz-1db            -22.6      <-140     -73.8     -85.3    -125.2       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -128.9 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -69.2 dBFS after 1.5 s (limit -45)  OK
```

DECI

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -23.5      -50.0     -26.7      11.1     -77.3       0  FAIL
tone-1100hz-1db            -12.6      -56.0     -29.6      11.1     -79.8       0  FAIL
tone-2701hz-12db           -38.5      -46.5      -3.2      26.5     -86.9       0  FAIL
tone-2701hz-1db            -27.5      -54.2      -4.9      26.5     -77.4       0  FAIL
tone-5301hz-12db           -38.3      -55.9       8.6      26.1     -84.6       0  FAIL
tone-5301hz-1db            -27.4      -60.6       8.6      26.1     -87.1       0  FAIL
tone-9102hz-12db           -43.2      -60.3      12.4      30.9     -78.8       0  FAIL
tone-9102hz-1db            -32.3      -69.3      12.3      30.9     -72.3       0  FAIL
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC none after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -48.6 dBFS after 1.5 s (limit -45)  OK
```

SHFT

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db          -136.0       -8.6     123.9      43.9     -85.7       0  FAIL
tone-1100hz-1db           -126.1      -16.5     125.0      44.9     -74.7       0  FAIL
tone-2701hz-12db          -137.4       21.9      27.4     124.5     -98.3       0  FAIL
tone-2701hz-1db           -126.3       21.9      27.1     124.4     -87.4       0  FAIL
tone-5301hz-12db          -139.3      -18.7      12.1     124.6    -105.5       0  FAIL
tone-5301hz-1db           -128.2      -26.1       9.5     124.5     -94.3       0  FAIL
tone-9102hz-12db           <-140      -21.4     122.7     119.5    -113.2       0  FAIL
tone-9102hz-1db           -130.7      -29.7     122.8     119.6    -102.7       0  FAIL
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -138.9 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -82.0 dBFS after 1.5 s (limit -45)  OK
```

FM

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db          -139.8       -4.2      17.3     127.0     -63.1       0  FAIL
tone-1100hz-1db           -119.1       -7.6       7.7     117.2     -61.5       0  FAIL
tone-2701hz-12db          -106.4      -14.7      93.6      69.3     -60.8       0  FAIL
tone-2701hz-1db            -95.7      -13.3      93.8      69.5     -54.4       0  FAIL
tone-5301hz-12db           <-140       -0.8      28.4     144.5     -60.1       0  FAIL
tone-5301hz-1db           -136.8       -9.5      18.7     134.9     -50.8       0  FAIL
tone-9102hz-12db           <-140       -4.4      42.2     150.8     -59.8       0  FAIL
tone-9102hz-1db           -132.9       -2.8      22.1     131.0     -49.6       0  FAIL
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -114.8 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -69.5 dBFS after 1.5 s (limit -45)  OK
```

DICE

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -10.3      -48.9    -112.1     -99.5    -125.3       0  ok
tone-1100hz-1db             -0.4      -25.8    -123.0    -112.1    -127.0       0  ok
tone-2701hz-12db           -10.0      -48.2    -116.1     -99.8    -125.5       0  ok
tone-2701hz-1db             -0.2      -25.0    -126.9    -111.6    -127.2       0  ok
tone-5301hz-12db           -24.4      -77.4     -95.0     -85.6    -125.0       0  ok
tone-5301hz-1db            -13.4      -55.3    -107.3     -97.1    -125.4       0  ok
tone-9102hz-12db           -29.6     -128.7     -86.0     -80.9    -125.1       0  ok
tone-9102hz-1db            -18.6      <-140     -65.7     -91.8    -125.2       0  ok
idle                    after the input stops: idle activity of 1 LSB value(s), peak -128.9 dBFS: a limit cycle or truncation bias in a feedback loop  NOTE
dc                      -60 dBFS DC in, after 1.5 s: DC -119.4 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -100.8 dBFS after 1.5 s (limit -45)  OK
```

</details>

## Timed USB tests on the listening build

OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` running in RAM. The starting release was `d1255bc3df8791f4`. C02, Part 1, T4, stopped. No flash, module installation or saved-set replacement.

```sh
npm run test:procedure -- johnson-johnson --package /tmp/johnson-johnson.mwrm --no-emulator --soak-seconds 60 --soak-pc-channel 11 --scene 'MKII 1.40C, bank C Part 1, C02 empty, C01 medium, T1 T3 T6 T7 FX2' --price-base c958a69785bc82e2
```

The procedure used FX2 for its scripted picks. The draft doctor covered compatibility in step 1. We skipped the optional emulator in step 5. The manual work below covers part of step 11. The submitter completed step 12 on the release base.

| Case | Observation |
| --- | --- |
| Self-test | One of one intact, one of one ran, longest frame 394 µs |
| One FX2 slot at a time | T1 and T5 both admitted in 115 ms |
| All eight on empty C02 | CPU 56.9%, DSP T1–4 peak 59.9%, T5–8 peak 63.1% |
| Part changes | 12 of 12 ran the expected effects within three seconds |
| MIDI soak | 1,200 operations, seed 1335676032, 62 s elapsed, CPU peak 53.1%. The health check passed. It recorded zero pattern changes with program changes on channel 11. MIDI program change response remains unverified. |
| Load | T1 replacing DELAY on C01 added 1.2 percentage points to the mean frame interrupt and 2.8 points to the CPU meter. At rest the interrupt rose by 0.1 point. |
| Admission | T1 passed on C02 and C01 with longest frames of 77.0% and 90.3% respectively, zero drops and zero stalls. |
| Put back | On C02 the working Part 1 matched its saved copy with no mutes and T4 selected. The development inventory matched the start. |

The 495-second procedure passed steps 1, 3, 4 and 6 through 10. The earlier CPU readings compare three eight-second readings per state. The earlier instance curve starts at 88.4% for the longest frame at rest, then 95.5%, 88.3%, 92.0% and 91.2% on T1, T3, T6 and T7. These maxima varied across takes. The hardware measurements used the default effect settings. The independent host profiling covers the extra cost of SHFT.

### Manual slot checks

In the 170-second timed test the loader reported Johnson Johnson at handle 10. We picked by this live handle and confirmed the FX1 and FX2 chooser names, both control pages and playheads on the LCD. The gallery was recaptured on the release build below.

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| FX1 with a stock effect | It could displace FX2 | T2 FX1, choose GIBR and set STPS 15 | VOWL ran with DELAY still on FX2 |
| Type and envelope | The chooser and the map might show different sounds | Turn setup C through the five types and turn D both ways | Saw VOWL, DECI, SHFT, FM and DICE. ENV read −34 and +32. GATE read 71 after turning it down. |
| Program labels | Encoder names might stay on the preceding effect | Change TYPE, C, D, E and MIX during playback | Saw GIBR with MOVE and MTH, 8BIT with HOLD, 120 with AMT, 294 with DPTH and the FM display, P7 with DICE, MIX 127 |
| Two copies on one track | Shared state could couple cycles | T2 FX1 FM and FX2 DICE, play on C02 and C01 | Separate playheads at 15 and 64 steps. FX1 and FX2 stayed selected on C01. |
| Guard and frame timing | DSP work could interrupt playback | Observe the guard with both active on C01 | Longest frame 86.1%, no skipped renders or late-entry waits, gap 423 µs |
| MAIN and CUE | Audio could click at transitions | Attempt a four-second USB recording on C01, T2 FM into DICE | Recorder reported `Octatrack not found`. Audio and dropouts remain unverified. The [preview](media/audio-preview.json) uses the assembled DSP with simulated timing. |
| Rollback and persistence | A saved Part could keep a missing slot | Return the scratch Part to stock and expire the trial | Matched the saved Part. No saved installation, replacement, project reload, removal while in use or power cycle. |

Both DSPs ran FX2 in the scripted trial. We did not independently test FX1 on the other core, ninth-lane refusal, forced DSP exhaustion, scene sound, recording or crash recovery on this revision. Diagnostic USB refusal counts rose during status reads. The loader logged no new crash, stall, freeze or skipped track. The manual rollback left C02 stopped, Part 1, T4 focused and all eight tracks on FILTER and DELAY. The development inventory was empty again. The release base returned in RAM with normal status on `d1255bc3df8791f4`. Its 22 live modules matched the starting set in order, including their handles. Johnson Johnson was absent.

### Earlier prototypes

The voice build `334861c63304` ran both slots on both cores and refused a ninth lane without displacing the current effect. The submitter tried a different set of sounds in a ten-minute RAM test of `afa6d9e18f73`. The loader rolled it back on time. An interrupted automated run on that build is excluded from the results above. The MIX prototype `6e76d2fe50ea` passed a separate automated trial. The envelope and final three non-vocal settings arrived in `788523731584`.

### Submitter's stage

The submitter liked the offline comparison and requested a separate 600-second trial. On 20 December 2026 the MKII ran package `788523731584` on release base `d1255bc3df8791f4`. We observed the module at handle 33 alongside all 22 original entries. The loader ran the full ten minutes and logged no crash, stall, freeze or skipped track. After rollback, the base reported normal status with 22 saved and 22 live. All live entries matched the starting inventory in order.

The submitter requested another ten minutes with the same build. During that second run the submitter reported “It's great, let's get it live”. The loader completed all 600 seconds. Diagnostic refusal counts rose to 155. No crash, stall, freeze or skipped track was logged. The second rollback restored all 22 entries in order, and the set digest matched the 22 local packages. The release base did not expose a panel view to confirm the submitter’s individual settings. This listening report does not establish exact swing, MIDI response, scene recording, project reload or reboot persistence.

The original procedure recorded a dirty tree. The later rebuild from committed sources produced exactly the same 17,940 bytes, checked by SHA-256 and direct comparison. The release checks below cover the library package.

### Release candidate on the unit

The full automated procedure ran on 20 December 2026 from clean revision `cbdbcc84710349ed78c087f997e3fb4f3ce40739` using the library package `6abec8cd8729483888dc5caf43f1d5f43fee8881f3bd233009a40ee21850cad2`. Octatrack MKII OS 1.40C, Modwerk 0.8.9 development base `c958a69785bc82e2` in RAM. The public package rebuilt identically using `npm run octatrack:module-packages -- --check`.

| Step | Result |
| --- | --- |
| 1–4 | Procedure doctor, 88 active modules and 3,828 compatibility pairs, package identity and cost model passed. The cycle scanner checked 12 existing records. No separate pipeline-stall scan of this module. |
| 5 | Optional emulator rehearsal omitted. |
| 6 | C02 Part 1, stopped, T1 muted, T4 focused, clean Part. The scratch Part was reloaded before the run to clear a missing trial slot. |
| 7 | Self-test passed, 1/1 intact and running. T1 and T5 FX2 admitted in 175 and 117 ms. All eight playing on C02 together reached CPU 58.2%, DSP peaks 59.9% and 63.0%. All 12 Part switches ran their expected effects within three seconds. |
| 8 | Seed 2142252730, 1,200 operations in 62 seconds. Passed health checks, CPU peak 48.9%. No MIDI program changes observed on channel 11. |
| 9 | Replacing DELAY on T1 FX2 on C01 added 1.1 points to the mean frame interrupt and 2.9 to CPU. At rest both changes rounded to zero. Longest frames with 0–4 instances measured 88.2%, 88.4%, 88.5%, 88.5% and 91.6%. Admission on the empty and medium patterns reached 76.7% and 89.1% with zero drops or stalls. See the [price](evidence/cpu-price.json) and [frame cost](evidence/frame-cost.json). |
| 10 | Back on C02 with the saved Part bytes, mutes, T4 focus and initial development inventory. Steps 1–10 took 500 seconds. |
| 11 | In a separate timed test we chose handle 33 in FX1 then FX2 on both T2 and T6. T2 ran GIBR with negative ENV, DECI, SHFT and then 15-step FM into 64-step DICE. T6 ran 2BIT with HOLD at minimum and MIX 127 into WAH while T2 retained both patterns. The frame guard read 78.1% peak with zero skipped renders and no waited entries. The four LCD images come from this test. The scratch Part was reloaded and matched the saved copy before expiry. |
| 12 | The author's listening report covers the preceding package `78852373`. No separate listening verdict on the two corner-case fixes. |

A second offline balance probe applied square waves at ten amplitudes from 1/16 to full scale on both cores with a split after the first sample. Across seven DECI programs the cores returned identical outputs. The greatest absolute average of the last 2,048 samples per amplitude was 0.5 of a 24-bit count. The signal audit repeated on the release code with the same verdicts as above.

### Saved installation and removal

We then ran the same library package on the same MKII development base on 20 December 2026.

```sh
npm run device:qualify -- --writes-ok --testing-entry run.md public/octatrack-modules/johnson-johnson/0.1.0-experimental.mwrm
```

The timed panel trial above had rolled back normally after 195 seconds. USB refusals reached 4,259 during that trial. The loader logged no crash, stall, freeze or skipped track. The separate saved test installed Johnson Johnson alone on the card. T1 and T5 FX2 were admitted in 116 and 115 ms, with frame peaks of 41.9% and 46.9%. With all eight tracks playing, CPU reached 62.4% and DSP peaks were 65.1% and 68.2%. All 12 Part switches ran the expected effects within three seconds. Uninstall passed. The card and live inventories were empty again. We checked C02 Part 1 against its saved copy and restored T4 focus before leaving the development base.

We returned to the starting 0.8.9 release base `d1255bc3df8791f4` in RAM and restored the original 22 packages from a verified backup. The unit reported 22 saved and 22 live. Its base identity, module set digest and ordered inventory including handles matched the start. Johnson Johnson was absent. No flash, project save and reload, physical power cycle with the module installed, forced crash, or verified MAIN and CUE capture. These readings belong to 0.8.9. We did not repeat the hardware run on 0.8.10.
