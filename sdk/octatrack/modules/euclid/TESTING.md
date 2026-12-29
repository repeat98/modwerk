# Euclid testing

Version: 0.1.7-experimental · author: [Jannik Aßfalg](https://github.com/repeat98)

## 0.1.7-experimental (22 December 2026)

This update changes the ColdFire frame hook. The DSP, control layout, PLAY
and resume adapters and the per-slot state size are unchanged. The unit
results come first; older hardware measurements further down refer to 0.1.6.

## On an Octatrack MKII, 22 December 2026

The owner's MKII on OS 1.40C, RAM-booted on development twin `3351c9f0` of base
0.8.10 (main 96c1e8746), bank C, Part 1. Package SHA-256 `cf20f4fbd502990f3a58ce52529507907944d3c954c1dfc8133a13202263a1a5`.
Every test rolled back, and the installed module set was unchanged afterwards.
**Nobody listened to the result**, by the owner's choice.

That is the release package. Costs and the soak ran on `9c335c6e`, whose code and data are identical; its
header is one format version older. The release package then passed the same trial itself:
eight of eight tracks, CPU 71.3 %, DSP peaks 67.3 % and 71.0 %, 12 of 12 Part switches.

**Instances.** The CPU and DSP guard admitted Euclid on all eight tracks (FX2). Playing together: CPU 70.8 %,
DSP peaks 67.3 % on T1–T4 and 70.2 % on T5–T8. 12 of 12 Part switches ran their own effects, no render skipped.

**Cost**, both versions in the same scene (C01, playing, three 8 s readings a state):

| | 0.1.6 | 0.1.7 |
| --- | ---: | ---: |
| Installed, unused: share of a frame | 0.0 | +0.1 |
| On T1 FX2: share of a frame | +6.5 | +5.7 |
| On T1 FX2: CPU meter | +3.9 | +3.3 |
| Longest frame, first instance | +3.3 | +3.7 |
| Longest frame, each further one | +1.7 | +1.7 |

The mean cost fell a little. The longest frame did not measurably change. Alone it was admitted on the empty and the
medium pattern (longest frames 68.4 % and 88.3 %), with no dropped render and no stall.

**Soak.** 60 s, shortened from 120 s by the owner. 1,200 MIDI messages (236 starts and stops, knobs, mutes, scenes and the crossfader) with the
effect confirmed on T1 and T5 before and after. No crash, stall or frozen frame, CPU meter at most
67.3 %. Its program changes never reached the sequencer, so the soak did not cover pattern changes.

Not tested: Keep and a power cycle, Part and project recall, an MKI, the full `test:procedure` run and long sessions.

### ColdFire

Run `python3 sdk/octatrack/modules/euclid/tools/compare_frames.py 36456d1df`
from the repository root with m68k-elf GCC 16.2, binutils and the built
octabam V4e emulator (`OCTABAM`, default `~/.cache/modwerk-upstream/octabam`).
It checks the generated assembly and links each version separately at the
same address. The probe counts instructions from entry into the frame hook
through its final jump. The emulated records alternate between the two frame
buffers. It uses no OS image. The counts exclude the original dispatcher,
cache and bus timing. The unit's savings are in the table above.

Each case ran 11,025 blocks of 16 frames. The mean and peak exclude the
first block, which includes slot initialization.

| Case | First block, old → new | Mean, old → new | Peak, old → new |
| --- | ---: | ---: | ---: |
| Hook running, no matching slot | 443 → 138 | 443.2 → 138.2 | 450 → 145 |
| One ENV | 1,883 → 478 | 748.4 → 392.4 | 845 → 473 |
| One GATE | 1,878 → 475 | 738.2 → 380.4 | 840 → 470 |
| One RAND | 1,893 → 491 | 735.5 → 375.9 | 856 → 487 |
| One LOOP | 1,877 → 473 | 735.5 → 375.9 | 840 → 469 |
| Four ENV, T1 and T2, both slots | 6,037 → 1,352 | 1,497.7 → 1,009.0 | 1,864 → 1,324 |
| Four ENV, T1/T3/T6/T7 FX2 | 6,219 → 1,514 | 1,679.7 → 1,171.0 | 2,046 → 1,486 |
| Sixteen slots with edits and removals | 22,587 → 4,790 | 3,770.1 → 2,689.7 | 6,051 → 4,825 |

The separate four-track run selected slot indices 1, 5, 11 and 13 in a
local copy of the same probe. All 16 outgoing cutoff or level words matched
on every block. The clock and selected slots' state matched at every
snapshot, including the 64
random values and generator position. The probe excludes the new seed flag
and padding. It checks registers, stack and both PLAY paths. The edit test
covers a clock wrap, a backwards correction, a 120 to 90 BPM change,
pattern change, global and per-track scale, swing mask edits, STOP and
resume. The sixteen-slot case tests control logic only. It makes no claim
about how many DSP effects the instrument admits.

All 16 native checks in `tools/verify/verify_euclid.py`'s `control_tests`
passed when called directly on the native C library. The vendored tree has
no named Euclid remix. Tests include 7 track speeds × 5 rates × 3 swing
amounts and precise pulse deadlines. A separate local comparison matched
2,000,000 randomized control calls against 0.1.6 and checked every integer
ramp from 0 through 32,767 against the original squared decay.

### Audio

Five independent pairs of 4 s stereo renders used both V4e traces to drive
the unchanged assembled filter through the DSP56300 interpreter. Each fed
the same synthesized stereo chords, bass and hats at 44.1 kHz, fully wet,
with the actual 33-entry cutoff curve, 13 steps, 5 pulses and 66% swing.
LP/ENV, AMP/GATE, BP/RAND, HP/LOOP and NOTCH/ENV all produced nonzero
output and matched sample for sample before fades and shared export gain.
The A/B WAV stays local. The TYPE history regression passed. No new
standalone aliasing, DC or idle-tail audit was run.

### DSP benchmark

The private SDK copy used the owner's OS 1.40C and static stock effects.
With the full registry, the legacy offline builder saw omitted effect IDs
32–34 beyond its 32-entry table. Neither payload could be read by
`send_probe`. The benchmark and cycle scan used a disposable module
inventory without ringbank, void and verberation. No shared source or
shipping selection was changed. The 88-module compatibility run used
the full repository.

I ran `python3 tools/harness/benchmark_stock_dsp.py`,
`python3 modules/euclid/perf.py bench OUT` and
`python3 modules/euclid/perf.py stress OUT --seconds 2` on the private tree.
The benchmark and stress image hash was
`257cb9981a6fb3e4c4413598e76bc238dd7d1904607df68d1b397da11b132075`.
The fixed, moving and split cases used one instance per core and subtracted
the null stub. These are peak executed instructions per sample.

| Effect | Unsplit | With splits |
| --- | ---: | ---: |
| Euclid | 179.94 | 187.75 |
| FILTER | 236.06 | 284.88 |
| SPRING REV | 257.50 | 314.19 |
| DJ EQ | 293.38 | 330.94 |

Eight tracks with CHORUS followed by Euclid, three LFOs per track and
20 locked slots per step ran with dirty state and memory guards. All 16
instances finished with zero clobbers and no hangs. Euclid made no stray
writes. The stock CHORUSes used their own scratch. The cycle scan modeled
223.38 cycles per sample. The static loop count was 182 and the marker
check passed.

`npm run perf:audit -- check sdk/octatrack/modules/euclid/evidence/performance.json --stamp`
passed all four checks.

| Check | Result |
| --- | --- |
| Record | DSP, euclid 0.1.7-experimental |
| Cycles | 4 × 182 = 728 of 3,120 per sample per core (23%), measured 187.75 per instance |
| Stock benchmark | 0.66 × FILTER, highest stock peak 330.94 |
| Stress | Four per core across eight tracks, no clobbers or hangs |

### Runtime test

`npm run module:dev -- euclid --build-only` twice produced identical plain
runtime packages, SHA-256 `9c335c6e2a8e036faeb3c78ae5c1e5aa231ccbd072b6aa6652afb03f5eb4f8a9`.
Code and initialized data went from 7,940 to 8,612 bytes. Seed data uses
the existing 164 bytes per slot. The unrolled track scan trades code space
for fewer instructions. The DSP still uses 385 words including its table.
The published standalone package follows a separate build path.

In the 1.40C development twin `38538a79456358f5` with both DSPs in lockstep,
a local emulator driver loaded the runtime into a disposable MODWERK/DRUMS
card session, selected chooser ID 29 on T1 FX2 and T5 FX1, edited controls,
played, stopped, restarted, deselected both and rolled back. Both playback
reads reported playing. The loader accepted 39/39 on each core with no
rejections or errors. No crash, stall, freeze or skipped track was logged.
The emulator's USB refusal counter read 93 throughout the four trial polls.
The emulator CPU meter saturated and cannot establish the CPU price.
`npm run modules:compat -- euclid` found no conflicts across 3,828 pairs.

### LCD captures

The 22 December captures show the actual MKII emulator framebuffer at
4× scale, transport stopped. The same test package ran on development
twin `38538a79456358f5` (MAIN SHA-256
`41d62c86edcaf1ae28c8d9b78bb2eef5ff7750005e0d68deea8179a60178b913`).
After the chooser confirmed T1 FX2 ID 29, I opened FX2 and FUNC+FX2.
Two reads of each page matched. REC, FUNC+BANK, DOWN twice selected SWING
on T1 at 50%. I inspected all three screenshots and rolled the trial back.

### Still to check

No hardware test on 0.1.7. On a unit, measure the installed and active
frame cost on one and four tracks, play a saved Part, change swing and RATE,
capture RAND into LOOP and restart. Remove and reselect just one slot,
check both cores and slots, then check Part and project reload and a power
cycle. Review the approval and standalone packages
before publication.

## 0.1.6-experimental on base 0.8.7 (16 December 2026)

Read from [the 16 December load record](../../../../docs/verification/2026-12-16-octatrack-module-load.md), not repeated
here: Octatrack MKII, OS 1.40C, development twin `04ff9c35` of base 0.8.7, bank C pattern 5, the exact package
`27263940…` against published 0.1.5 `69a5ecd3…`. Whole frame used, unused during playback (median of three 8 s windows)
39.380 % against 41.815 % (empty playback 39.382 %); selected on T1 FX2 46.429 % against 46.418 %; after Part reload
39.260 % against 41.632 %. So it rests when unused and costs the same in use. It was also one of 76 modules loaded
together on the same twin while C05 played with no waits or skipped
renders. The 19 December rebuild on current main reproduced `27263940…` byte for byte. Not covered: a listen, an MKI,
a power cycle, the test procedure's unit steps.

## 0.1.6-experimental: one release, at rest on base 0.8.1 (25 November 2026)

0.1.6 is now one release: the resting detours below (#1868) together with octabam's three DSP speed-ups (#2057, `filter.asm`), on main `75a8c5c69`. Packages were rebuilt in the pinned image (`build-modules-isolated.sh`, `modules:import --development`), and Euclid's and Tape Echo's standalone recipes re-pinned to the new `dsp-packages.json` and `filter.asm`. `octatrack:module-packages -- --check`: every package identical (Play Modes held, #764). Published package `27263940…`.

- **At rest, on a unit** (MKII, OS 1.40C, development twin `493c9cc5` of base 0.8.1, project Dev17, `npm run device:price`, three readings of 8 s per state, 25 November 2026). The plain runtime build of this source was used (`module:dev --build-only`, `91af771d`, all three detours flagged resting).

  | | at rest: frame / CPU | in use: frame / CPU / DSP (peak) |
  | --- | --- | --- |
  | 0.1.5 (published) | +1.1 / +0.7 | +3.7 / -0.3 / +4.8 (+6.0) |
  | 0.1.6 | +0.0 / -0.1 | +3.9 / +4.2 / +5.7 (+5.9) |

- **In use:** the DSP reading isn't lower despite the speed-ups (one run of three readings, peaks equal within 0.1); the cycle scan's -9.1 cycles a sample is the static figure. Not re-measured by ear.
- Not run on this release: Part/project reload and power cycles, an MKI. The instance curve and the test procedure's software steps follow below.
- **Performance record, on a computer** (26 November 2026, `evidence/performance.json`): from `sdk/octabam`, `python3 tools/build/cycle_count.py` (the module's `measure`), `python3 tools/harness/benchmark_stock_dsp.py`, `python3 modules/euclid/perf.py bench OUT` and `python3 modules/euclid/perf.py stress OUT --seconds 2`, then `npm run perf:audit -- check … --stamp`. The DSP filter alone, on a private image (`0c23ac7d…`); not hardware.
  Correction: its `method` text dates the 25 November unit reading to twin `cd450fed` of base 0.8.2 with DSP +3.1; that reading was on twin `493c9cc5` of base 0.8.1, DSP +5.7 (peak +5.9), as in the table above. The record stays as signed, because the owner's approval covers its bytes.

  | | |
  | --- | --- |
  | cycles | 4 x 182 = 728 of 3120 per sample per core (23 %), measured 187.75 per instance |
  | stock benchmark | 187.75 vs FILTER 284.88 (0.66x); the dearest stock effect is 330.94 |
  | stress | 4 per core, eight tracks, 3 LFOs and 20 locked slots, 2 s, no clobber, no hang |
- **Module pool, on a unit** (26 November 2026): two rolled-back trials of `27263940…` on development twin `46c30886` of base 0.8.2 read 10,480 bytes each, the loader extent of base 0.8's module record (#2284).

### Test procedure: euclid 0.1.6-experimental, 27 November 2026

Build: revision `f57544fc2` (the owner's re-signed build approval of 27 November); the runner builds the plain runtime
package `91af771d…`; the published package is `27263940…` (identical in CI's octatrack-source rebuild).
`npm run test:procedure -- euclid --no-unit --no-emulator`, 9 s.

| # | Step | Result |
| --- | --- | --- |
| 1 | Software checks (`npm run module:doctor -- euclid`) | passed |
| 2 | Beside every other module (`npm run modules:compat -- euclid`) | passed |
| 3 | Name the build (`npm run module:dev -- euclid --build-only`) | passed: `91af771d` |
| 4 | DSP cost model (`node scripts/cycle-scan.mjs check`) | passed, after `cycle-scan.mjs record euclid` re-recorded the scan on this source (`perf.py` joined it; the DSP code and its 223.38 cycles a sample are unchanged); the unit's in-use reading (5.4 points = 245 cycles) is 1.10 of the model, its peak (281) above the dearest model |
| 5-10 | Emulator rehearsal and the unit steps | not run in this run: left out with `--no-emulator` and `--no-unit` |
| 11-12 | By hand, and the submitter's own stage | to do: the owner's |

On the unit, 26 November 2026, outside the runner: `device:price --write --curve --memory` of the published `27263940…`
on the owner's MKII (development twin `46c30886` of base 0.8.2, built from main `48f4a9b9c`; Dev17 C04, rebuilt in the
working copy): at rest frame +1.7 points, in use on T1 FX2 frame +4.2 and DSP T1-4 +5.4 (peak +6.2); curve first 4.2,
each 0.5 (points 82.1, 84.8, 86.8, 87.3, 87.8 on T1, T3, T6, T7); admitted alone on the empty (56.2 %) and the medium
(85.1 %) pattern, nothing dropped, no stalls; rolled back.

Not tested on a unit for this record: the runner's scripted pass and soak, a power cycle, a listen.

## 0.1.6-experimental: rests while no slot uses it (prepared 20 November 2026, tested on 0.7.11 below)

No code change. A `runtime.json` holding only `"rests"` marks its ColdFire detours `eu_frame_hook` (0x4000d562, every frame), `eu_start_hook` (0x4009c3d4) and `eu_resume_hook` (0x4009c4d4). On a base that judges
effect modules (#1849, base 0.7.11, loader capability 2048) the base rests the module while no slot of the project,
working or saved, names its effect id and no live slot runs it: those detours hold stock's bytes. Its DSP code is
resident on demand as before.

- **Why:** 2.5 points of the frame interrupt at rest in its `evidence/cpu-price.json` (`npm run device:price`, playing; MKII, development twin `d3d71297` of base 0.7.8, the Tresor Prep scene, 18 November 2026). The owner's goal (20 November 2026): an installed module nobody uses costs nothing.
- **Note:** PLAY resets Euclid's phase through `eu_start_hook`: while it rests no slot names Euclid, so no phase is kept; it wakes before a pick lands.
- **Not built yet:** the builder change that takes a rests-only `runtime.json` for an effect is in #1849; the package
  row then needs `requiresCapabilities: 2048`, and the standalone recipe re-pins after #1862.
- **Test procedure:** not run (no build; the unit was off USB, then held by another session, on 20 November 2026).

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Installed, no slot names it | the detours must hold stock's bytes and cost nothing | `device:price` at rest, same scene as before | not run: not built, unit unavailable |
| Picked while playing | the wake writes its sites masked before stock writes the pick | frame guard over the pick window, a stock effect pick as control | not run |
| A Part, pattern or bank change bringing it in | must not need a wake | any slot of the project keeps it awake (base host test) | pass (host, #1849); unit not run |
| A paste or a project load putting it on a live slot | it runs unpatched until the next tick | the live slot wakes it within a tick (base host test) | pass (host); unit not run |
| Both slots and two instances | the effect id is one for every slot | picks on T1 and T5 | not run |
| Undo of the trial that brought this version | resting sites restored while resting | whole-set trial and Undo | not run |

## 0.1.5-experimental — 18 November 2026 (#1690)

Fix: the filter path clears AMP's gain (`x:(r7+$26)`) with the three filter tap weights. Before it, TYPE passing AMP
(on the way from HP to NOTCH) left the dry signal mixed into every later filter type.

- **Emulator, not hardware:** `test_filter_type_history.py` assembles `filter.asm` and runs it under the vendored
  DSP56300 interpreter on a stereo 440 Hz sine, FREQ mid, MIX fully wet: LP for 200 blocks against LP, one AMP
  block, LP. On 0.1.4 the AMP gain stayed at `0x400000` and the settled output differed by up to half its peak
  (-6.2 dB); on 0.1.5 the gain is 0 and the output is identical, sample for sample. The test fails on 0.1.4's file.
- **Not tested:** this version on a unit (owner-approved update, `sdk/approvals/euclid-build-approval.json`), chip
  cycles (one instruction a block more), BP, HP and NOTCH after AMP (the same cleared weight serves them).

## Earlier versions

This revision updates author credits only. The historical evidence below is retained; no new hardware or DSP qualification is claimed.


## Source evidence

Evidence source: repeat98/octamad commit `b8deefc88b2c3e5f3c6158e364eb741df1924e1d`. Read [the original record](README.md).

The source describes pattern, timing, changing-type and cutoff-sweep verification. No current hardware-load percentage or final storage measurement is claimed here.

## Commands and results

Declared native gates:

`tools/verify/verify_euclid.py`

This SDK import did not rerun these gates. CPU-heavy checks remain paused. Historical results are source records, not new qualification of the SDK or a combined configuration. Record exact commands, tested source commit, workload, modes, track count, duration and results here whenever the module changes.

## Hardware and limitations

Hardware status: untested. ColdFire modulation drives the filter/amplitude path. A comparable CPU/DSP utilization measurement is not available.

Do not claim a passed hardware test without a model, image version, conditions and actual result. Packaging parity is separate from audio quality and hardware safety.

## OT UI captures — 1 October 2026

Module version: 0.1.2-experimental. Actual firmware-rendered LCD pixels captured
through the headless `ot_emu` interactive panel and `lcd_view.py`;
128×64 LCD, integer scale 6, MKII panel, transport stopped. Empty
scratch FAT16 card; no samples, personal projects or hardware connection.

The image was compiled from a temporary copy of the original seven module
sources and their required internal loader; pending imports were excluded.
Build environment: `REMIX=ui-capture XBUS=1 SPEC=1 DEV=0 BUILD=79
OCTABAM_STATIC_STOCK=0 OCTABAM_NO_CACHE=1`; native `build_bus.main()`
uses the catalog's seven-module profile (`MINIVERB`, `TAPE ECHO`, `EUCLID`
on FX2; the three station modules and Euclid added to FX1). No native
qualification, stress, audio-render or firmware parity gates were run.

Local MAIN OS build SHA-256: `5162680d8bc342deb623cef00307f2a343f539a90f0bfcef59b59ceb4c60bb83`.
Emulator binary SHA-256: `93484e4b71c70f48f795825103146a36ef95ef9ac06ee627e28608ae3e3bb3eb`.

Panel sequence and PNG hashes are recorded in [media/capture.json](media/capture.json).
Capture command: `ot_emu --image <local-image> --card <empty-scratch-card>
--dsp --frame --ms 3000 --interactive --lcd <temporary-plane> --main-level off
--rtc host --mkii`; input uses panel key rows and encoder detents. Export:
`lcd_view.png(lcd_view.screen(lcd_view.read_plane(<temporary-plane>)), <png>, 6)`.
The maintained equivalent is `scripts/capture-module-ui.py`; see
[the capture workflow](../../../../docs/MODULE_UI_CAPTURES.md).

Only screenshots, hashes and documentation are retained. This evidence
does not alter the existing hardware status or qualify a firmware release.

Publication metadata was synchronized with current main without changing native code.
The capture record preserves the original draft version and records the source-file
comparison binding these exact pixels to this documentation/media-only update.

## 0.1.4 clock reset safety

The reset fix is imported from octabam #620 at 6f9e5bc9. Generated ColdFire assembly is rebuilt from control.c and hooks.s with the same toolchain that reproduces the previous source exactly. Both PLAY paths still call one reset routine, now with the full status register saved and audio interrupts masked.

Hardware restart under interrupt load, chip worst-case timing, aliasing, DC, clipping and idle audio: **not tested for this version**. Historical software and UI records above do not qualify this changed runtime. Software verification passed: the 16 upstream control checks cover all step/pulse counts, seven track speeds, swing, rotation/loop state, envelope/gate edges and counter wrap. The generated assembly was compiled with the baseline-reproducing toolchain. Native/browser comparison passed all 98 selected configurations (42 matching builds and 56 matching refusals), including rejection of altered original firmware. No hardware or chip timing is inferred from these checks.

The owner approved retaining the existing 0.1.3 UI documentation for this clock-only update. PNGs and their historical capture metadata remain unchanged; no new UI capture or hardware test is claimed. The exact-source approval records `retainedUiVersion`, and publication validation still checks the documented access and control views.
