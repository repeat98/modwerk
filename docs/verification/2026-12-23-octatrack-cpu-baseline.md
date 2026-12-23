# Octatrack CPU baseline, 23 December 2026

The current CPU implementations are the reference for module performance. On one MKII, a stock note with one unassigned module was within 1.23 µs of the initial empty run. Playing FM on that track cost about 27 µs more than the empty run. Playing Grain cost about 46 µs more. These are whole audio interrupt differences for one workload. They cannot establish the impact of all installed modules, guard pricing or long-run stability.

## Build and scope

The private RAM image used OS 1.40C, Modwerk 0.8.10 at `2f95a7839`, development instrumentation and a startup clock correction. The first interrupt initialized the late-entry clock. All later intervals went through the existing late-entry path. The correction and its regression test were applied for the private build only. Its identity began with `4e6cb44041883be9`. The released base begins with `0541c8f4461502ac`. The 90% DSP allowance and CPU guards stayed intact. The development image was built for RAM and exceeded flash capacity.

Only the released CPU modules and a private CPU FM variant were used, one at a time. The DSP synth and Grain ports were excluded. The 0.8.11 change for repeated six-track PLAY fallbacks depends on a different admission implementation and stayed in its own worktree. None of the development builds was flashed or published.

## Empty base versus original stock firmware

A private ColdFire emulator counted executed instructions from audio interrupt entry through its return for 4,800 frames of the same empty transport fixture on each image. The original 1.40C MAIN matched the local stock digest. The same emulator also ran the exact released 0.8.10 image with an empty card fixture. All three loaded the project and passed the kernel gate. A trace using the return instruction instead of a fixed end address reproduced both earlier series and their per-address counts. These numbers include the base guards and development code. They are instruction counts only. There is no stock hardware timing counter equivalent to the Modwerk one used below.

| MKII emulation | Median instructions | Mean | Maximum |
| --- | ---: | ---: | ---: |
| Stock 1.40C | 14,046 | 14,064.52 | 14,202 |
| Released 0.8.10, empty fixture | 14,760 | 14,778.59 | 14,917 |
| Development image, no modules | 14,763 | 14,781.59 | 14,920 |

The release added 714 instructions per median interrupt over stock. The private development image added 717. Both increases round to 5.1%. Counting executed branches, handlers and displaced instructions, then subtracting the original instructions in the same ranges, attributed 216 extra instructions to LFO depth, 96 to destination selection and 96 to the parameter store. The three sites ran 24 times per frame. Together they accounted for 408 instructions, 56.9% of the mean difference between the development image and stock. The source selection hook added another 72. Memory access, cache behavior and timing on silicon can change the relative costs.

## CPU packages on the MKII

Stock C01 playback preceded C02. T1–4 and T6 used FLEX. T5 started with STATIC. FX1 used FILTER and FX2 was empty on every track. A single boot supplied all measured windows. The unit was muted. Each number below is the median of seven window means in microseconds per CPU frame interrupt for manual notes on T5. The final column is the highest observed active frame percentage. No package was left loaded between trials.

| Package | Stock note with package unassigned | Playing selected machine | Highest active CPU |
| --- | ---: | ---: | ---: |
| No modules, initial | 141.75 | — | 69.0% |
| FM 0.1.7 `843bae95d77c04f1` | 141.81 | 168.68 | 73.5% |
| Private CPU FM `b3fa8e5e8c40a799` | 142.07 | 169.17 | 74.6% |
| Grain 0.2.0 `db1cb96a163450ce` | 142.98 | 187.99 | 79.2% |
| No modules, repeat | 141.61 | — | 70.5% |

With a stock note first, both FM versions retained the stock renderer until their first FM note. The idle medians were 136.17 µs released and 135.47 µs revised. In a separate pair, both versions started with the Modwerk renderer in the current and next slots. The private version checked the live Part on the next frame and selected the silent supplier for the current slot. Each idle number uses three no-note window means.

| Same starting slots | Loaded | Assigned before first FM note | Playing | After notes | Peak CPU |
| --- | ---: | ---: | ---: | ---: | ---: |
| Released FM | 121.41 | 148.93 | 168.91 | 136.07 | 74.5% |
| Private CPU FM | 121.03 | 135.68 | 169.19 | 135.67 | 75.3% |

The 13.25 µs idle saving depends on the initial route. With the modules in reverse order, direct assignment after Grain began with stock slots and the private FM version measured 135.32 µs idle and 169.27 µs active. The candidate showed no active speedup.

The 77 active windows covered 124,282 frames. No new skips, late waits, sheds, refusals, crashes or stalls were recorded in these tests. USB failed to return after the first RAM startup and after the return boot, requiring physical restarts. The log showed both requested images started. The cause of the USB failures is unresolved. The successful boot and the six timed package rollbacks were checked separately. C01–C04 and all four working and saved Parts matched the starting hashes before returning. Two final readbacks matched the original release and all 23 modules.

## Decision

Keep the CPU renderers. Retain the idle change as a private candidate. Measure the no-handler LFO path and active FM and Grain rendering separately before changing any shared code. Check dense starts, multiple instances, MKI behavior, listening and persistence before release. Earlier DSP trials used a different development base, so a cross-build difference cannot be attributed entirely to the renderer.
