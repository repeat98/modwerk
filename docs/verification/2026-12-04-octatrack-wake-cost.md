# What the Octatrack's `wake` figure is: FM Synth, Amiga, Analog BD and SYNTIZ, 4 December 2026

`frame-costs.json` books each machine as `first` (one instance on the Part, "with what waking it from rest adds") and `each` (every further one), and the site sends `wake = first - each`. The booked wakes are large: FM Synth 32.3, Amiga 22.6, Analog BD 16.2, SYNTIZ 13.1 points of the longest frame. Before anyone optimizes them, this run asks whether they are real, and what they are: work done at wake, cache misses of the code and data a track's path enters, or the frame guard capping the longest frame near the line.

**Answer.** Only FM Synth has a wake cost, and it is not wake work: it is what FM Synth costs while it is awake, with no FM track on the Part that plays. Amiga, Analog BD and SYNTIZ have none. Their booked wakes come from the curve fit (`curveFit`, `scripts/octatrack-price.mjs`): on the 22 and 23 November curves the third and fourth instances added less than the second, near the line, and the fit takes `each` from those small steps, so `first - each` grew. In today's runs the first instance cost the same picked from rest as picked with the module already awake. No reading dropped a render.

## Setup

- Laslo's MKII, OS 1.40C. Development twin `00c1b07e1261eee8…` of main `62da7fced` (base 0.8.5's sources), beta flags without controller rows plus `--dev` and `--stream-channel`. For Analog BD, twin `755ca7c591f51faf…`: the same, with trust rows encoded against the first twin's link (`base_bound.py rows`), and Analog BD's reviewed recipe swapped for one captured against that link while building ([driving](../OCTATRACK_DRIVING.md)). The development build packs 1,340 bytes over a flash slot, so both twins were built with that one check skipped locally. They were RAM-booted only. Nothing was committed or flashed.
- Packages: the published FM Synth 0.1.5 (`791e26c5`), Amiga 0.3.0 (`acae3fef`) and SYNTIZ 0.1.1 (`c3a97ecc`). Analog BD 0.1.7 is base-bound, so its package was built for the twin with `base_bound.build` (`85b63b1e`, the same sources).
- Scene: test project at 120 BPM, bank A, Part 1. Readings on medium A01 (trigs on steps 1/5/9/13 of T1-T4, T6 and T7; T2 and T4 play samples; stock alone 78.5 to 79.6 %). Picks on empty A02 after it played. Each reading: STOP, PLAY, 8 s, the `guard` window (longest frame and skipped renders since the reading before).
- Each module ran in one trial with the measuring cost table (`each` booked 0, as the curve uses), with the Part's CPU allowance at 400 %. Machine picks went through the machine list (`machinePick`), and the tracks went back to STATIC afterwards. Every trial rolled back, and the checkout's table was sent back.
- Two runs per module, one after the other: `npm run device:price -- --curve T1,T3 --readings 3 --seconds 8`, then a script with these arms, two readings each:
  - `rest`: installed, no track names it.
  - `awake0`: the machine on T8 of Part 2. The base keeps a machine awake while any Part of the project names it (`mc_scan`). Nothing changed on Part 1, which plays.
  - `awake1`: as `awake0`, plus T1 on Part 1.
  - `awake2`: as `awake1`, plus T3.
  - `restAgain`: all taken off, and the module rests again.
  - `rest1`: T1 picked from rest.
  - `rest1b`: the same T1, read again.

## Readings

Longest frame in % of a frame (both readings, the higher first in the "+" column). The "+" column is over the mean of `rest` and `restAgain`, the module installed and resting. Dropped renders: 0 in every reading.

| Module | rest | awake0 | awake1 | awake2 | rest1 | rest1b |
|---|---|---|---|---|---|---|
| FM Synth | 80.1 / 79.0 | 105.8 / 103.5 (+25.9) | 107.7 / 106.9 (+27.8) | 111.0 / 110.9 (+31.1) | 110.1 / 107.8 (+30.2) | 109.3 / 108.5 (+29.4) |
| Amiga | 80.7 / 80.4 | 79.5 / 78.7 (-0.6) | 97.8 / 96.2 (+17.7) | 106.4 / 104.6 (+26.3) | 98.4 / 98.0 (+18.3) | 96.3 / 95.5 (+16.2) |
| Analog BD | 79.3 / 79.2 | 82.1 / 79.3 (+2.5) | 97.4 / 97.0 (+17.9) | 109.7 / 107.9 (+30.2) | 97.7 / 97.4 (+18.2) | 97.2 / 97.0 (+17.7) |
| SYNTIZ | 81.5 / 80.3 | 81.5 / 80.6 (+0.7) | 89.1 / 89.0 (+8.3) | 97.5 / 94.6 (+16.7) | 94.8 / 88.5 (+14.0) | 88.9 / 88.7 (+8.1) |

The mean frame interrupt, the same arms:

| Module | rest | awake0 | awake1 | awake2 | rest1 |
|---|---|---|---|---|---|
| FM Synth | 37.2 | 40.9 | 52.4 | 55.0 | 52.4 |
| Amiga | 37.2 | 37.2 | 54.4 | 61.0 | 54.3 |
| Analog BD | 37.3 | 37.4 | 61.4 | 71.4 | 61.4 |
| SYNTIZ | 37.1 | 37.1 | 51.3 | 56.6 | 51.3 |

The `device:price` curves the same day, on the same scene and twins, in points over the reading at rest:

| Module | 1 instance | 2 instances | Admission, medium |
|---|---|---|---|
| FM Synth | +27.1 (106.6 %) | +32.6 | refused (booked 32.8) |
| Amiga | +17.6 | +26.7 | admitted, 96.1 % |
| Analog BD | +16.8 | +28.2 | admitted, 99.9 % |
| SYNTIZ | +9.5 | +14.8 | admitted, 92.4 % |

## What tells the causes apart

- **Wake work.** It would show as `rest1` well above `awake1`, or as `rest1` above `rest1b`. Amiga and Analog BD: within 0.6 and 0.3 points. FM Synth: 2.4 over `awake1`, within the readings' spread. SYNTIZ: one reading right after the pick from rest was 94.8 against 88.5 to 89.1 in the five others. That is a one-off of up to 6 points in the first seconds after a wake, if it is real. One reading cannot tell it from the longest frame's scatter. **No module has a wake cost of the size booked.**
- **The guard capping near the line.** The guard counts every render it skips (`guarded_as`, `machine_registry.c`), so a capped reading shows dropped renders. None dropped today, and the gaps were already there below the line: FM Synth's +25.9 at `awake0` has no FM track on the Part at all. The old curves did flatten near the line: Amiga's third instance stopped at 115.5 % with 3 renders dropped, and SYNTIZ's steps were 16.2, 7.9, 5.5 and 1.3 up to 112.4 %. That flattening, and not the guard limiting a single instance, is where Amiga's and SYNTIZ's small `each` come from. Its cause past about 105 % is not isolated here.
- **Cache misses of code and data the path enters.** These show as cost while the module is awake whatever plays. That is FM Synth's `awake0`: +25.9 on the longest frame and +3.7 on the mean, with no FM track on the playing Part. The other three cost nothing at `awake0`. So FM Synth's awake code runs on stock tracks' frame path. While any Part of the project names FM Synth, every pattern pays about 26 points of the longest frame. FM Synth answers `ev_in_use` itself (GLIDE on sample tracks, legacy markers), and #2603 rests its frame-path take hooks only while it is unused, so it does not cover this case. Which of its handlers costs this was not bisected.

## What this means for the table and for items 4 and 5

- **FM Synth.** The 26 points belong to the awake module, not to a track: one track adds about 2, the second about 3. Making FM Synth cheaper means its frame-path entries on tracks that are not FM's, measured with FM Synth named on another Part, the `awake0` arm. Booking it as wake is right in effect, but wrong in where it is charged: a project that has FM Synth on Part 2 plays Part 1 at +26 without any pick to refuse.
- **Amiga, Analog BD, SYNTIZ.** Their wake is a fitting artefact. Read from today's arms, Amiga costs about 18 first and 8.6 each, Analog BD about 18 and 12.3, SYNTIZ about 8.5 and 8.4. Their `first - each` is about 9, 6 and 0, not 22.6, 16.2 and 13.1. Re-booking needs their curves read again with three or four instances (owner's procedure); this record does not change the table.
- `curveFit` takes `each` from the steepest step from the third instance on. That fit turns a curve that flattens near the line into a large `first` and a small `each`. Whether it should, and whether the flattening itself is the guard's or the frame's, is for the owner to decide before the tables are read again.

## Not measured

- **Paused costs.** No reading here has a machine track that cannot sound, so the brief's paused figures (FM Synth 20.0, Amiga 5.4, SYNTIZ 2.2) were not read again.
- The light pattern (A03) arm, planned to tell the guard apart: not run, since no gap needed it.
- POLY8 (paused, per the brief), UNGEMACH, Grain and Tape Echo.
