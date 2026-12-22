# Digitakt II ColdFire SRAM trial, 18 December 2026

**A small gain on one physical Digitakt II.** Putting Modwerk's insert-effects frame handler in SRAM saved 2.39 µs per call during pattern changes. It used 2,404 of the 3,840 bytes available. Average ColdFire audio-frame load fell by 0.51 percentage points around the switch. The largest playback spikes remained close to 87%. The next useful test is to time the rest of the frame during those spikes before deciding which code deserves the limited space.

## What changed

One private OS 1.17 development image, SR01, contained two byte-identical copies of the body of `core_fx_insert_frame`. The usual DDR copy and the core's `.fast` copy shared data, helpers, dispatch and probes. A stopped-only selector picked one, with a copy check and DDR fallback. Both copies were timed with the same ColdFire timer. This tests instruction placement in Modwerk's controller code. The comparison cannot isolate other routines, stock firmware, total device CPU use or how long a requested pattern change takes.

The unmodified build first reproduced LP13 exactly. The experimental image kept every section outside MAIN identical to LP13, including the sound chip. Both images used the same linked LOOP player and restored five saved modules at generation 173. No changes were made to the project, flash or kept set by the test driver.

| Build | Identity |
| --- | --- |
| Starting and restored LP13 | RAM CRC `1e9de32f`, controller `6bcc570c` (163,272 bytes), image SHA-256 `da0fbce196483e02f806eaa1f949181b71411594b69b72c0697a71bae9214ac5` |
| SR01, based on `3b1b076aed9e` with private instrumentation | RAM CRC `973d2dbe`, controller `7e9868e4` (167,212 bytes), image SHA-256 `9eacaee7e1dd85ad9c9294af4d0e85b8e5bf8f9120f72653a8ea278145d58b4e` |
| Linked routine, both placements | SHA-256 `dfc5d0fe040fd37ed0b643cf923c9ffa280225faca869f059726c94017665be3` |

## Hardware measurements

The pilot confirmed A02 → A03 → A02 on the screen. It is excluded from the results. At 120 BPM the existing A02 ran six tracks and A03 ran eight, with one 16-step bar per pattern. Each of eight runs started on stopped A02 and alternated six times before double STOP. The unit reported 3,000 frames between successive changes within each run. MIDI carried the controls and readings. USB audio capture stayed closed.

For each change the probe observed the current pattern pointer in the audio interrupt. It accumulated the 32 preceding frames, the first frame with the new pointer and 31 following frames, 42.67 ms at 1,500 frames per second. The frame budget came from elapsed timer ticks over 750 frames. The routine time includes the common call and timer overhead. Group means weight each change equally. Each placement had 12 switches in each direction across four runs.

| Measure | DDR | SRAM | Saving |
| --- | ---: | ---: | ---: |
| Mean routine time per frame | 16.67 µs | 14.28 µs | 14.3% |
| Mean load of the first frame with the new pattern | 60.07% | 59.24% | 0.83 points |
| Mean load over 64 frames | 54.49% | 53.98% | 0.51 points |
| Mean of the 64-frame peaks | 62.66% | 62.11% | 0.54 points |
| Highest single frame in those 64-frame intervals | 65.60% | 65.88% | None |
| Mean of the wider peaks going into A03 | 87.13% | 86.71% | 0.43 points |
| Mean of the wider peaks returning to A02 | 80.73% | 79.93% | 0.81 points |
| Worst observed load across all runs | 87.7% | 87.3% | 0.4 points |

Differences use unrounded readings. Each wider peak is the maximum across the half-second LOAD window containing the change and one on either side. The three windows cover 1.5 s, with the position of the change varying inside the middle window. In 18 of 48 changes the peak was in the following window. The LOAD readings cannot pinpoint the exact frame of those larger spikes. The maxima alone give little confidence about worst-case improvement.

| Run | Placement | Routine mean (µs) | Mean load over 64 frames | Highest LOAD | Highest DSP block (cycles) |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | DDR | 16.91 | 54.65% | 87.7% | 480,403 |
| 2 | SRAM | 14.37 | 54.10% | 86.6% | 464,844 |
| 3 | SRAM | 14.33 | 54.00% | 87.2% | 478,560 |
| 4 | DDR | 16.51 | 54.39% | 87.5% | 486,721 |
| 5 | SRAM | 14.27 | 54.00% | 87.3% | 464,744 |
| 6 | DDR | 16.62 | 54.47% | 87.3% | 477,378 |
| 7 | DDR | 16.65 | 54.44% | 87.4% | 465,254 |
| 8 | SRAM | 14.16 | 53.81% | 86.9% | 479,686 |

Across adjacent pairs the routine saved 2.18–2.54 µs and the mean 64-frame load fell by 0.38–0.63 points. The direction held in both run orders. This is a repeated comparison on one instrument and one scratch workload. No listening, pattern latency, full-load or release claim follows.

## Checks and limits

| Case | Result |
| --- | --- |
| Software, build identity and emulator | The offline base procedure at runner revision `f038001d619f` passed steps 1, 3 and 5. The SDK reported 1,207 cases executed and 93 skips. The exact SR01 image ran 13,070 paired emulator blocks with no missing blocks, halt or DSP failure to idle. An independent snapshot confirmed both copies and 3,321 SRAM calls. |
| Timing boundaries | A host test exercised all 750 offsets over 2,250,000 synthetic frames including timer wrap, the endpoints of the interval and peaks just outside it. |
| RAM identity and saved set | The standard USB runner requires a flashed base. Separate queued MIDI checks covered the two RAM image identities, loader state, screen, live package hashes, generation and load. The initial reference digest belonged to LP12. Before upload the driver verified the digest from the actual LP13 controller CRC. |
| Placement and direction | Switched only when stopped. The inactive counter stayed fixed throughout each measured run. Both directions completed in all runs. Copy failure and switching during playback were not deliberately induced. |
| Continuity and headroom | All 261 observed half-second windows were complete with 750 DSP readings each, no window gaps within runs. No reported drops, refused events or unaccounted requests. The highest DSP block was 486,721 of 666,667 cycles. |
| Return | LP13 rebooted into RAM. The original controller identity, idle A02 screen, five live hashes and generation matched. No flash, Keep or power cycle. |
| Outside this trial | No full compatibility sweep, persistence, endurance, audio capture, listening verdict or player-led test. |
