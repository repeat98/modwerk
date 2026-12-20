# Johnson Johnson 0.1.0-experimental

## Both slots

The FX1 and FX2 candidate has package SHA-256 `334861c63304fbd52781112ba894f53f48c55a74982339680c4a723fd7a0d0e8`. It uses 8,192 bytes of ColdFire code and data with independent clocks for slots 0–15. The DSP program and per-slot state are unchanged. The stream pool has eight lanes. Run the package command below with `--slots both`. The two-slot test drives the real fill callback twice per track at different cycle lengths and checks page selection and Part offsets for all eight tracks. It passed, as did the original grid, DSP and performance tests.

## Earlier FX2 trial

The 20 December 2026 run used revision `e7d142aefce299c729696e517e7c8a6a224cbdd9` and USB package SHA-256 `5d1f70e9380cb509dcf854cab94beca81d061b6ff27a4329471ae7ae8f39a977`. The following command builds the 12,028-byte package from the repository root.

```sh
npm run module:dev -- johnson-johnson --build-only --slots fx2 --state 28 --cycles 155 --cycles-kind executed --out /tmp/johnson-johnson.mwrm
```

The program takes 995 DSP words per core, including 544 coefficient and gesture words. Each slot takes 28 X words and no Y delay line. At eight instances the two cores hold 1,990 P and 224 X words in total. The ColdFire payload is 7,572 bytes with 32 relocations. One stream lane per active track supplies step, phase and fill. No private clock or stock patch sites.

## Host checks

From this folder run `python3 -B generate.py --check`, `python3 -B verify.py` and `python3 -B perf.py`. All passed.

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

OS 1.40C, Modwerk 0.8.9 development twin `c958a69785bc82e2` running in RAM. The starting release was `d1255bc3df8791f4`. No flash, module installation or saved-set replacement. The unit ran a scratch project. We first used clean Part 2, switched back to Part 1 and reloaded its saved copy with the owner's OK to discard scratch changes.

### By hand

The 230-second trial used C02. The USB driver's name lookup failed to resolve the new effect. Selecting the live FX2 handle from inventory worked. The LCD showed JOHNSON X2 and all seven voice labels on T2. Turning all six encoders on both pages changed their values. The cursor moved during playback. Holding scene A exposed the stock dials. T2 kept its 64-step GIBR map beside T6 with WAH at 16 steps. The trial logged no crash, stall, freeze or skipped track. The working and saved copies of Part 2 matched again. The [capture record](media/capture.json) identifies the setup, running WAH and running GIBR screenshots. The [preview](media/audio-preview.json) uses the assembled DSP with simulated timing.

### Procedure

```sh
npm run test:procedure -- johnson-johnson --package /tmp/johnson-johnson.mwrm --no-emulator --soak-seconds 60 --scene 'MKII C02, Part 1, stopped' --price-base c958a69785bc82e2
```

The 492-second procedure passed steps 1, 3, 4 and 6 through 10. The draft doctor covered compatibility in step 1. We skipped the optional emulator in step 5. The manual work below and the earlier display trial cover part of step 11. Step 12 remains with the submitter.

| Case | Observation |
| --- | --- |
| Self-test | One of one intact, one of one ran, longest frame 397 µs |
| One FX2 slot at a time | T1 admitted in 115 ms and T5 in 119 ms |
| All eight on empty C02 | CPU 58.1%, DSP T1–4 peak 56.6%, T5–8 peak 60.9% |
| Part changes | 12 of 12 ran the expected effects within three seconds |
| MIDI soak | 1,200 operations, seed 1735483468, 62 s elapsed, CPU peak 48.7%. The health check passed. It recorded zero pattern changes, so MIDI program changes remain unverified. |
| Test-bank changes | On-unit panel selections moved between C01 and C02. With GIBR on T2, the display showed 1 of 1 in RAND and 11 and 14 of 15 in EVEN. A separate MIDI program 32 sent on channel 11 left the unit on C02. |
| Load | T1 replacing DELAY on C01 added 1.1 points to the frame interrupt, 2.7 to the CPU meter and 2.3 to its DSP mean. At rest the interrupt rose by 0.1 point. |
| Admission | T1 passed on C02 and C01, longest frames 76.2% and 89.6% respectively, no drops or stalls. |
| Put back | The timed packages rolled back and the development inventory was empty. On C02 the working Part 1 matched its saved copy with no mutes and T4 selected. |

[CPU readings](evidence/cpu-price.json) compare three eight-second readings per state. The [instance curve](evidence/frame-cost.json) starts at 93.1% for the longest frame at rest, then 89.3%, 87.9%, 91.1% and 90.7% across T1, T3, T6 and T7. These maxima varied across takes. The fitted zero additional cost per pick does not mean an instance is free.

A second timed trial ran for 115 seconds after the procedure. On C01 we tried to record four seconds with GIBR on T2 at DENS 100. The USB recorder returned `Octatrack not found`. The two frame gaps read 423 and 392 µs. The guard logged no skipped tracks. USB diagnostic refusals increased during the tests, including during health reads. There was no new crash or stall in the timed trial. MAIN and CUE audio, clicks and dropouts remain unverified.

After rollback we returned to the original 0.8.9 release base in RAM. The unit reported normal status on `d1255bc3df8791f4`. All 22 original inventory entries, including their handles and order, matched. The release base reported 22 in the set and 22 live. Johnson Johnson was absent.

### Edge cases and remaining work

| Case | Risk | How run | Result |
| --- | --- | --- | --- |
| Display and gate | An apparent hit may sound on the wrong step | Compare the gain decision with C and watch the MKII playhead | Matched on the host. Timing by ear is open. |
| Repeated seeds | A phrase could change every pass | Compare the GIBR output at three positions within each step | Passed |
| Private state | One track could change another | Edit T2 and T6 on different cores, run eight host instances with guards | Independent maps and no host overwrites. Audio isolation is open. |
| Stock controls | The map could obscure editing | Hold scene A | Dials visible. Trig locks and scene sound remain open. |
| CPU and DSP load | A pick could stop playback | Eight FX2 slots on C02, admission on C01, guard and late-entry readings | Passed for those scenes. No forced DSP FULL or recovery test. |
| Rollback and persistence | A project could keep a missing slot | Return the scratch Part to stock and expire the trial | Matched the saved Part. No saved installation, replacement, project reload, removal while in use or power cycle. |

### Submitter's stage

Pending. Listening on the unit, tempo and swing by ear, locks, MIDI and scene recording, playing beside the owner's other modules, saved installation, project reload and restart are outside these timed trials. FX1 is outside this effect's placement. The draft stays unlisted.
