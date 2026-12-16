# Octatrack playback load with 77 individual modules, 16 December 2026

Repitch and Euclid were the largest unused costs among the modules still available. Their existing update drafts saved **2.932 and 2.435 percentage points** of the audio frame respectively in separate playback tests. Once assigned, each cost about the same as its current version. POLY8 remains paused. Its first individual reading is included and it was excluded from every later comparison.

[All 77 measurements and package hashes](2026-12-16-octatrack-module-load.csv) · [Earlier stopped trials with all 77 installed together](2026-12-16-octatrack-large-set-timing.md)

[The combined playback repeat](#combined-playback-repeat-on-boot-1337) passed the frame checks with 76 installed, including both drafts. The CPU warning occurred during loading while stopped.

## Repeat measurements

These percentages are the **whole frame used** on the same pattern. Empty playback in the longer comparisons used 39.382% (median of four readings). Each unused result is the median of three 8 s windows per build, with the order varied. Each selected result is one 8 s window, followed by one 5.8 s window after Part reload with the package still installed. All versions are experimental.

| Package | Unused during playback | Selected on T1 | After reload | CPU while unused |
| --- | ---: | ---: | ---: | ---: |
| Repitch 0.2.1 | 42.519% | 42.619% | 42.294% | 60.856% |
| [Repitch 0.2.2](https://github.com/repeat98/modwerk/pull/1866) draft | 39.587% | 42.610% | 39.517% | 58.956% |
| Euclid 0.1.5 | 41.815% | 46.418% | 41.632% | 60.431% |
| [Euclid 0.1.6](https://github.com/repeat98/modwerk/pull/1868) draft | 39.380% | 46.429% | 39.260% | 58.813% |

- **Repitch** left the two rate and pitch detours out while unused. Both came back with STATIC TSTR set to RPCH and slept again after reload. The original package kept both installed. The first encoder move only reached BEAT, so the Part was reloaded and the selection repeated. Both the live parameter and the working Part then read 4. The link could not confirm the sample tempo. The draft’s residual 0.205 points deserves a standard release measurement against the 0.2-point target.
- **Euclid** ran on T1 FX2, confirmed by the live effect number before and after playback. RELOAD brought back DELAY. The lower cost comes from resting when unused. This test establishes no improvement in the cost of an active instance.
- Each exact draft package passed a 20 s emulator load and Undo. Both branches passed software procedure steps 1–4 and the 80 module-set and memory tests. The two package comparisons are independent. Adding the savings would not measure the effect on a combined set.

## Individual screening

Octatrack MKII, OS 1.40C, development twin `04ff9c35` of 0.8.7 with the timing change in `ccb872be9`, boot 1335. Bank C, pattern 5, Part 1 had four trigs apiece on T1–T6, T3 muted, FILTER and DELAY on all eight tracks. No new trigs were needed.

Installed the 77 packages from step 7 one at a time in RAM and checked each hash. After 2.2 s, measured roughly 1.2 s stopped, started playback, allowed 1.28 s and measured roughly 2.6 s. Ten meter samples per window. Stopped, undid the trial and checked the empty inventory, full set identity, Part checksum, trig masks, transport and incident log each time. The screen measures the cost of having each package installed with no deliberate assignment. Some system functions run automatically. Only the two candidates above received separate activation and return-to-idle tests.

The ten empty controls, one after each group of six to eight trials, gave a playback median of 39.209% (39.156–39.317%) and a stopped median of 30.331%. Two preliminary calibration windows were excluded. The initial stopped reading was 24.906% before playback and some early windows were cooler. Compare small differences cautiously. The longer comparison above uses its own controls.

| Next to investigate | Added frame time during playback | Author |
| --- | ---: | --- |
| Slow LFO | +0.671 points | nathangroth |
| Scope | +0.418 | ilia-murzinov |
| Track Solo | +0.398 | twwwy |
| Tuner | +0.280 | timhastie |
| Pickup FreeLoop | +0.248 | bgeorge77 |

Repitch (+3.072), POLY8 (+2.213) and Euclid (+2.027) led the screen. The other 69 packages were at or below +0.2 in these short readings. Repeat the smaller differences with the formal pricing tool before deciding on changes with their authors. The largest runtime costs per UI tick were Songbook (58.5 µs), Tiempos (44.8), Arr Rows (42.2) and Bounce (41.3). Those modules each added less than 0.1 points to the audio frame here.

**CSV guide.** Percentages are absolute loads. The `playing_delta_pp` column subtracts the screening control median. The CPU meter, the DSP meters and microseconds per UI tick describe different work. The confirmed and draft columns use the longer comparisons. Blank means unmeasured. Historical active prices appear only where an earlier price record matches the package SHA-256 and includes that state (20 of 77). The first-instance budget comes from the existing admission table. Neither historical column is a new active reading.

## Timing and first combined attempt

Across the 77 individual screens there were no new incidents, waits or skipped renders. The highest entry delay across their windows was 28.909 µs, below the 80 µs wait threshold. Peak frame use during the short playback windows reached 84.724%. The separate comparisons also recorded no waits, skips or new incidents.

A follow-up trial loaded **76 together** with the two drafts substituted and POLY8 omitted. The stopped frame reading was 31.488%, peak 41.678%. The harness issued PLAY and STOP, then discarded the playback reading when its five-second rollback retry limit expired. The OT entered recovery. A stopped hot-CPU record appeared during the combined trial. There was no held or skipped frame on the subsequent read. This trial cannot establish a combined playback saving or a clean pass.

The documented set allowance is `max(20000, setBudget(rows))` milliseconds for rollback, 38 s here. Continuing the rollback on a fresh session finished in 12.166 s, generation 190. The full empty digest, inventory, working and saved Part, focus, mutes and all 16 bank C trig counts matched. USB had zero reconnects. The owner power-cycled per [the driving guide](../OCTATRACK_DRIVING.md) after recovery. On boot 1336, 0.8.5 `ddb56b72` had the same eight saved and live modules, order, effect numbers and full set digest as boot 1334. No missing references.

Only the already matching test Part was saved for RELOAD. No project save, card sync, Keep or flash. Sound, a soak, all controls and active workloads for the other 75 packages, the MKI and the 0.8.7 release build remain unverified in this pass.

## Combined playback repeat on boot 1337

**All 76 modules loaded together and the C05 pattern played with no waits or skipped renders.** One high CPU warning occurred during loading while the transport was stopped. Undo completed in 16.416 s within the 38 s allowance. The collector saved each reading before Undo.

The same MKII on OS 1.40C ran the 0.8.7 development twin `04ff9c35`. Reproduce the set by taking the 77 step 7 packages in their original order, omitting POLY8 and substituting the Repitch 0.2.2 and Euclid 0.1.6 draft files named by their hashes. The 76 live module IDs matched. Set upload SHA-256 `b3b5a7cb2962437fd5c3ca556b4fd844274e513cf407ca94bd34acd928f3a7d6`.

| C05, same Part and mutes | Mean frame | Peak frame | CPU meter | Max entry delay |
| --- | ---: | ---: | ---: | ---: |
| Empty before, playing | 38.952% | 78.612% | 54.813% | 6.364 µs |
| 76 loaded, stopped | 31.494% | 41.329% | 46.525% | 7.205 µs |
| 76 loaded, playing | 42.299% | 86.407% | 59.050% | 8.242 µs |
| Empty after Undo, playing | 39.394% | 79.470% | 58.863% | 6.576 µs |

Each playback window ran for about 8 s after a 1.28 s warm-up. The set used 3.126 percentage points more frame time than the mean of the two empty controls. The 16 CPU readings during the set’s 22,406 measured frames ranged from 57.4% to 60.4%. DSP meters averaged 40.3% on T1–4 and 45.5% on T5–8. The stopped measurement lasted about 2.2 s after 3.4 s of settling. Startup waits were read separately before the controls. From the first control through Undo and the last control there were no waits, skips or entries past the 80 µs threshold. The largest observed delay was 41.167 µs in the load and settling window.

The log first showed the 100% CPU warning between the pre-upload check and the loaded inventory check, before PLAY. The meter had settled by the stopped measurement. The firmware limits repeated high CPU reports for ten minutes, so the playback meter samples matter too. No crash, stall, freeze, brake or USB reconnect appeared.

Undo restored the full empty digest and inventory at generation 2. Working and saved Part checksums, focus, mutes and all 16 bank C trig counts matched. After returning by RAM boot to 0.8.5 `ddb56b72`, boot 1338 matched boot 1336 on all eight saved and live modules, order, effect numbers and full set digest. No references were missing.

This is one short playback test with the modules installed and the original track assignments. No all-effects stress test, listening check or release-image test was performed. The [later comparison](2026-12-16-octatrack-qualification.md) used the 76 current packages on another boot. It measured 9.329 points over empty on C05 across eleven windows. The difference of 6.203 points comes from unequal runs on two boots.
