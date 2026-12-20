# Johnson Johnson 0.1.0-experimental

## Build under test

The 20 December 2026 run used revision `aaf8259091b0c6c3f5f1738cddab291738682dbe`, 0.1.0-experimental, USB package SHA-256 `334861c63304fbd52781112ba894f53f48c55a74982339680c4a723fd7a0d0e8`. The following command builds the 12,648-byte package from the repository root.

```sh
npm run module:dev -- johnson-johnson --build-only --slots both --state 28 --cycles 155 --cycles-kind executed --out /tmp/johnson-johnson.mwrm
```

The program takes 995 DSP words per core, including 544 coefficient and gesture words. Each slot takes 28 X words and no Y delay line. At eight instances the two cores hold 1,990 P and 224 X words in total. The ColdFire payload is 8,192 bytes with 32 relocations and zero BSS. Each of the 16 possible insert addresses has its own grid state. The stream pool has eight shared lanes, with one lane per active insert for step, phase and fill. No private clock or stock patch sites.

## Host checks

From this folder run `python3 -B generate.py --check`, `python3 -B verify.py` and `python3 -B perf.py`. All passed.

- The paired test drives the actual fill callback twice per track at different cycle lengths. It alternates call order, runs for 130 steps and checks the FX1 and FX2 grid positions, live STPS and both pages' Part offsets on every track.
- In a second host check we placed the two DSP instances at their actual state indices (1 + 3 × position for FX1 and 2 + 3 × position for FX2). Each pair had two separate synthetic lanes. We sent step 3 to one side and STOP to the other, then swapped. The active side matched an isolated render and the other was stereo dry in all 64 cases across both cores, four positions and splits at 1, 7, 15 or none. No stray writes or clobbers.
- The ColdFire C code ran against synthetic clock inputs. The tests covered seven speeds, swing, transport reset, counter wrap, 4,096 pairs of track and cycle lengths and the event pixels under the playhead.
- The C map and the assembled gain decision matched at 49,920 positions over the three modes and every cycle length. RAND at SEED 11 and DENS 44 picked steps 3, 4, 5, 9, 11, 14 and 16 of 16.
- Stereo comparisons passed on startup with no lane, transport stopped, MIX zero, DENS zero and after closing the mix. A closed gate passed the input at the tested edge. Silent input stayed silent. Both dirty-state seeds gave the same output. At maximum resonance the last 1,024 samples of the decay peaked at five 24-bit counts.
- All seven voices produced distinct renders. A held phase across 64 positions produced 18 different GIBR outputs from the 20-entry vocabulary. The comparison also checks VARY, split triggers, parameter fractions and both DSPs under automation.

An additional GIBR check rendered 1,024 samples of `G.noise(1024, .2, 9)` from fresh state for each of 64 steps at phases 4,096, 16,384 and 28,672, with DENS 127, EVEN, MIX 127 and VARY 0. Across seeds 11, 63, 97 and 5 the three-phase output tuples distinguished all 20 gestures. Replaying every fifth position at SEED 11 gave identical results. Switching to 63 changed 61 of 64 positions.

### Performance

`npm run perf:audit -- check sdk/drafts/johnson-johnson/evidence/performance.json` passed. The [record](evidence/performance.json) cites the existing SPRING REV reference.

| Check | Result |
| --- | --- |
| Static loop | 4 × 120 words per core, 480 of 3,120 |
| Measured peak | 133.6 unsplit and 149.2 instructions/sample with a split, rounded up to 150 for the audit |
| Reference | 150 / 314.19 for SPRING REV, or 48% |
| Stress | Four instances per core, 12 moving controls, dirty state, two seconds of input and two of silence, no clobbers, stray writes or hangs |
| Core peaks in the stress run | 596.5 and 565.4 instructions/sample |

### Signal audit

Generate the plan with `npm run fx:audit -- plan /tmp/jj-plan`. In this folder, run the snippet below, then run `npm run fx:audit -- check /tmp/jj-plan /tmp/jj-renders` from the repository root. This holds GIBR halfway through step 3 at the high settings in `voice.DEAR`. Tone values use dBFS for output and DC, and dBc for harmonics, aliasing and residual. Moving vowels and transients are separate from this steady test.

```python
from verify import G, Path, TABLE, assemble, stream, v

with G.workdir('jj-audit-') as tmp:
    asm = assemble(Path(tmp))
    G.render_fx_audit(asm, Path('/tmp/jj-plan'), Path('/tmp/jj-renders'), v.DEAR,
                      image=asm.image(extra=TABLE, x=stream()))
```

```text
signal                  out dBFS  harmonics  aliasing  residual   DC dBFS   rails  verdict
tone-1100hz-12db           -26.3      -81.3     -96.1     -77.7    -125.0       0  ok
tone-1100hz-1db            -15.4      -59.3    -105.3     -86.9    -124.6       0  ok
tone-2701hz-12db           -25.9      -80.5    -101.9     -78.2    -123.9       0  ok
tone-2701hz-1db            -15.0      -58.4    -113.3     -88.6    -124.8       0  ok
tone-5301hz-12db           -32.5      -94.1     -83.0     -70.7    -123.9       0  ok
tone-5301hz-1db            -21.5      -71.6     -95.5     -82.3    -123.7       0  ok
tone-9102hz-12db           -37.0     -125.3     -86.2     -66.3    -123.4       0  ok
tone-9102hz-1db            -26.0     -138.1     -80.4     -77.5    -124.1       0  ok
idle                    after the input stops: digital silence  OK
dc                      -60 dBFS DC in, after 1.5 s: DC -122.9 dBFS after 1.5 s (limit -45)  OK
dc-tone                 -60 dBFS DC in, after 1.5 s: DC -79.2 dBFS after 1.5 s (limit -45)  OK
```

## Timed USB tests on an Octatrack MKII

OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` running in RAM. The starting release was `d1255bc3df8791f4`. C02, Part 1, T4, stopped. No flash, module installation or saved-set replacement.

```sh
npm run test:procedure -- johnson-johnson --package /tmp/johnson-johnson.mwrm --no-emulator --soak-seconds 60 --soak-pc-channel 11 --scene 'MKII 1.40C, bank C Part 1, C02 empty, C01 medium, T1 T3 T6 T7 FX2' --price-base c958a69785bc82e2
```

The procedure used FX2 for its scripted picks. The draft doctor covered compatibility in step 1. We skipped the optional emulator in step 5. The manual work below covers part of step 11. Step 12 remains with the submitter.

| Case | Observation |
| --- | --- |
| Self-test | One of one intact, one of one ran, longest frame 394 µs |
| One FX2 slot at a time | T1 admitted in 114 ms and T5 in 117 ms |
| All eight on empty C02 | CPU 58.5%, DSP T1–4 peak 56.7%, T5–8 peak 59.4% |
| Part changes | 12 of 12 ran the expected effects within three seconds |
| MIDI soak | 1,200 operations, seed 1822837304, 62 s elapsed, CPU peak 49.0%. The health check passed. It recorded zero pattern changes with program changes on channel 11, so MIDI program changes remain unverified. |
| Load | T1 replacing DELAY on C01 added 1.0 point to the mean frame interrupt and 2.5 points each to CPU and DSP mean. At rest the interrupt rose by 0.1 point. |
| Admission | T1 passed on C02 and C01, longest frames 73.8% and 88.7% respectively, no drops or stalls. |
| Put back | On C02 the working Part 1 matched its saved copy with no mutes and T4 selected. The development inventory matched the start. |

The 492-second procedure passed steps 1, 3, 4 and 6 through 10. [CPU readings](evidence/cpu-price.json) compare three eight-second readings per state. The [instance curve](evidence/frame-cost.json) starts at 93.1% for the longest frame at rest, then 87.9%, 88.8%, 88.5% and 90.4% on T1, T3, T6 and T7. These maxima varied across takes. The fitted zero additional cost per pick does not mean an instance is free.

### Manual slot checks

In the 195-second trial the unit reported the module at handle 10. We picked by this live handle and confirmed the FX1 and FX2 chooser names, both control pages and playheads on the LCD. See the [capture record](media/capture.json) for the four screens.

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| FX1 with a stock effect | FX1 may read FX2's settings or displace it | Pick on T2 FX1, set STPS 15 and play C01 | WAH moved from 15 to 4, FX2 stayed on DELAY |
| Two copies on one track | Shared state could couple cycles | T2 FX1 WAH, FX2 GIBR while playing C02 | FX1 showed 2 and 12 of 15, FX2 showed 10 and 6 of 16. After changing FX2 to FILL with 64 steps, FX1 still showed RAND with 15. |
| Other DSP | A slot index could select the other core | T5 GIBR at STPS 1 in FX1 with WAH in FX2 | FX1 showed 1 of 1 in EVEN and FX2 showed 13 of 16 in RAND |
| Stock editing | The map could obscure controls | Hold scene A on FX1 | Stock dials visible. Trig locks and scene sound remain open. |
| Lane limit | A ninth pick could silence another track | Run both inserts on T1, T2, T5 and T6 and try T3 FX1 | All eight played on C02. The ninth displayed STREAM FULL and T3 kept FILTER. Returning T6 FX2 to DELAY freed a lane and T3 FX1 then loaded. |
| Guard and frame timing | DSP work could interrupt playback | Observe the guard with four pairs active | Longest frame 79.9%, no skipped renders or late-entry waits, gap 410 µs |
| MAIN and CUE | Audio could click at transitions | Attempt a four-second USB recording on C01, T2 FX1 | The recorder reported `Octatrack not found`. Audio and dropouts remain unverified. The [preview](media/audio-preview.json) uses the assembled DSP with simulated timing. |
| Rollback and persistence | A saved Part could keep a missing slot | Return the scratch Part to stock and expire the trial | Matched the saved Part. No saved installation, replacement, project reload, removal while in use or power cycle. |

Both slots ran on both cores. No forced DSP memory exhaustion, crash or recovery test. The diagnostic USB refusal counter rose during status reads. The loader's timed verdict recorded no new crash, stall, freeze or skipped track. The manual rollback left C02 stopped, Part 1, T4 focused and all eight tracks on FILTER and DELAY. The development inventory was empty again. The release base returned in RAM with normal status on `d1255bc3df8791f4`. Its 22 live modules matched the starting set in order, including their handles. Johnson Johnson was absent.

### Earlier FX2 prototype

On the same unit, revision `e7d142aefce299c729696e517e7c8a6a224cbdd9` and package `5d1f70e9380cb509dcf854cab94beca81d061b6ff27a4329471ae7ae8f39a977` passed the draft doctor, scripted USB trial, health soak and load checks. The first trial used Part 2. On returning to scratch Part 1 the operator confirmed the project was disposable and we reloaded the saved Part. We saw all seven voice labels, the stock dials with scene A held, and the 1, 15, 16 and 64 step layouts. The channel 1 MIDI soak recorded no pattern changes. The unit returned to its original set of 22 live modules before the two-slot run. The two builds share the same DSP code and vocabulary. The ColdFire slot routing and controls changed.

### Submitter's stage

Pending. Listening on the unit, tempo and swing by ear, locks, MIDI and scene recording, playing beside the owner's other modules, saved installation, project reload and restart are outside these timed trials. The draft stays unlisted.
