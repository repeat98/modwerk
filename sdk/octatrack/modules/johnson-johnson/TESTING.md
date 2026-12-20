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
- A second offline render used an original drum loop at 120 BPM. The reference for the chosen sound was an 18-second render of the same effects. After correcting the idle tail, a rerender of that comparison was byte-identical. The module preview adds two GIBR bars and ends with DICE at MIX 127. The [preview recipe](media/audio-preview.json) records the source and settings. After decoding, the peak was −3.20 dBFS with zero clipped samples.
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

## Timed USB tests on an Octatrack MKII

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

The 495-second procedure passed steps 1, 3, 4 and 6 through 10. [CPU readings](evidence/cpu-price.json) compare three eight-second readings per state. The [instance curve](evidence/frame-cost.json) starts at 88.4% for the longest frame at rest, then 95.5%, 88.3%, 92.0% and 91.2% on T1, T3, T6 and T7. These maxima varied across takes. The hardware measurements used the default effect settings. The independent host profiling covers the extra cost of SHFT.

### Manual slot checks

In the 170-second timed test the loader reported Johnson Johnson at handle 10. We picked by this live handle and confirmed the FX1 and FX2 chooser names, both control pages and playheads on the LCD. See the [capture record](media/capture.json) for the four screens.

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

The original procedure recorded a dirty tree. The later rebuild from committed sources produced exactly the same 17,940 bytes, checked by SHA-256 and direct comparison. The first release checks below distinguish the private trial from the library package.
